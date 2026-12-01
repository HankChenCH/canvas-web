// @vitest-environment jsdom
/**
 * TextEditingOverlay（react 移植，工票 20261201-fee5 AC2）——vue 包
 * textEditingOverlay.mount.test.ts 的同域移植（行为子集 = 工票验收相关面）：
 * - 双击入口（beginAt）：命中 TextLayer 才进入；textarea 初值/聚焦/样式换算
 * - 字体族解析同源（AC2）：经内核 canvasFontCssFamily 同一缝，textarea 与画布
 *   内容层呈现同字体（内置默认 sans-serif；URL 引用解析 canvas-font- 族）
 * - 提交漏斗：Esc / Ctrl+Enter / blur / 画布点按（handle.commitEditing）各恰一步
 * - IME 守卫：合成中（isComposing/keyCode 229）Esc/Enter 不误提交不误退出
 * - 空文本提交 = 删除图层，可撤销；blur 对外部指针交互豁免（延迟提交语义）
 * - zoom 变更：元素不重建、transform 跟随、光标 selection 不丢（React 非受控
 *   value：样式 prop 更新不触值不触选区——vue 版的样式 watch 防御性恢复在此
 *   由非受控语义天然成立，测试钉住）
 * - 会话期 live 联动（ADR 0019）：面板权威写 → 编辑框实时跟随；键入零文档变更
 *   → 布局零变化
 * - 表达式诊断提示条：会话表达式态语法错在场/修好消失/静态态不出现
 * - 草稿接管：查找替换旁门写 → textarea 全量接管新值
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement, createRef } from 'react'

import { EditorSession, canvasFontCssFamily, type Canvas, type FrameScheduler } from '@hankchen/canvas-editor'

import {
    TextEditingOverlay,
    type TextEditingOverlayHandle,
} from '../../src/canvas/TextEditingOverlay'

// ---- jsdom 环境桩 ----

if (typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
    })) as unknown as typeof window.matchMedia
}

class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
}
if (typeof globalThis.ResizeObserver !== 'function') {
    ;(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub
}

/**
 * 工具条屏幕恒定尺寸桩：诊断条/翻转断言需要确定尺寸——原型 getter 按根类名
 * 精确返回桩值（本文件环境隔离不外泄，其余元素照旧 0）。
 */
const TOOLBAR_SIZE = { width: 240, height: 28 }
for (const prop of ['offsetWidth', 'offsetHeight'] as const) {
    Object.defineProperty(HTMLElement.prototype, prop, {
        configurable: true,
        get(this: HTMLElement) {
            if (!this.classList.contains('cn-edit-toolbar')) return 0
            return prop === 'offsetWidth' ? TOOLBAR_SIZE.width : TOOLBAR_SIZE.height
        },
    })
}

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(layers: Canvas['layers']): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    // 画布视口尺寸（工具条翻转/钳制边界）：真实装配里由 CanvasSurface 呈现环境同步
    editor.setSurfaceSize(800, 600)
    return editor
}

interface Mounted {
    editor: EditorSession
    handle: TextEditingOverlayHandle
    host: HTMLElement
    container: HTMLElement
}

function mountOverlay(editor: EditorSession): Mounted {
    const handle = createRef<TextEditingOverlayHandle>()
    const container = document.createElement('div')
    document.body.appendChild(container)
    // 挂进宿主容器：overlay 的 getHost = 根元素 parentElement，须与「外部交互元素」
    // 区分开（真实装配里宿主 = surface 根 div，面板/工具栏在其外）
    act(() => {
        render(createElement(TextEditingOverlay, { editor, ref: handle }), { container })
    })
    const root = container.querySelector('.cn-text-overlay')!
    return { editor, handle: handle.current!, host: root.parentElement as HTMLElement, container }
}

const shape = (width = 100, height = 50) => ({
    width,
    height,
    autoWidth: false,
    autoHeight: false,
    lineHeight: 1.2,
    padding: { top: 0, bottom: 0, left: 0, right: 0 },
    border: { top: null, bottom: null, left: null, right: null },
    backgroundColor: null,
})
const base = {
    name: '',
    visible: true,
    priority: 10,
    shape: shape(),
    align: { horizontal: 'left' as const, vertical: 'top' as const },
    position: { anchor: 'top-left' as const, x: 40, y: 30 },
}

const docWithText = (text: string): Canvas['layers'] => [
    { ...base, type: 'TextLayer', text, expression: null, font: '', fontSize: 16, fontColor: '#111827', angle: 0, autowrap: false },
]
const doc = (): Canvas['layers'] => docWithText('你好画布')
const imageDoc = (): Canvas['layers'] => [{ ...base, type: 'ImageLayer', src: null, expression: null }]

/** 图层盒 100×50 @ (40,30)：中心点场景坐标 */
const layerCenter = { x: 40 + 50, y: 30 + 25 }

function textareaOf(mounted: Mounted): HTMLTextAreaElement | null {
    return mounted.container.querySelector('textarea')
}

function enterEditing(mounted: Mounted): HTMLTextAreaElement {
    let entered = false
    act(() => {
        entered = mounted.handle.beginAt(layerCenter.x, layerCenter.y)
    })
    expect(entered).toBe(true)
    const el = textareaOf(mounted)
    expect(el).not.toBeNull()
    return el!
}

/** 键盘事件直发（原生监听 + React 委托两路都覆盖；act 包裹手势桥 setState） */
function fireKey(el: HTMLElement, init: { key: string; ctrlKey?: boolean; isComposing?: boolean; keyCode?: number }): void {
    act(() => {
        const event = new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: init.key,
            ctrlKey: init.ctrlKey === true,
        })
        if (init.isComposing !== undefined) Object.defineProperty(event, 'isComposing', { value: init.isComposing })
        if (init.keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: init.keyCode })
        el.dispatchEvent(event)
    })
}

/** 输入事件直发（诊断/补全监听 input 缝；keydown 不派发 input） */
function fireInput(el: HTMLTextAreaElement): void {
    act(() => {
        el.dispatchEvent(new Event('input', { bubbles: true }))
    })
}

const settle = async (): Promise<void> => {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
    })
}

afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
})

describe('beginAt：双击进入编辑', () => {
    it('命中文本层：textarea 挂载、聚焦、初值 = 文档文本、字体族 = canvasFontCssFamily 同源', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)

        const el = enterEditing(mounted)

        expect(el.value).toBe('你好画布')
        expect(document.activeElement).toBe(el)
        // AC2：字体族解析经内核 canvasFontCssFamily 同一缝（内置默认 → sans-serif）
        expect(el.style.fontFamily).toBe(canvasFontCssFamily(''))
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
    })

    it('进入编辑全选保持（入口聚焦全选不被后续渲染回打）', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)
        await settle()

        expect(el.selectionStart).toBe(0)
        expect(el.selectionEnd).toBe(el.value.length)
    })

    it('样式换算：translate 按呈现视口折算屏幕像素、scale 补缩放，字号/行高为场景像素', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        const style = el.style
        // cam (0,0) zoom 1：盒左上 (40,30) → translate(40px, 30px) scale(1)
        expect(style.transform).toBe('translate(40px, 30px) scale(1)')
        expect(style.transformOrigin).toBe('0 0')
        expect(style.width).toBe('100px')
        expect(style.height).toBe('50px')
        expect(style.fontSize).toBe('16px')
        expect(style.lineHeight).toBe('20px') // ceil(16 × 1.2)
        expect(style.textAlign).toBe('left')
        expect(style.whiteSpace).toBe('pre')
        expect(style.color).toBe('rgb(17, 24, 39)') // jsdom 将 #111827 归一化
        expect(style.paddingTop).toBe('0px')
    })

    it('center 纵向锚点按 CSS 行盒模型折算 padding-top（字形盒心 = 锚点，不差半行）', () => {
        const editor = makeEditor([
            {
                ...base,
                shape: { ...shape(), padding: { top: 2, bottom: 3, left: 4, right: 5 } },
                align: { horizontal: 'center', vertical: 'center' },
                type: 'TextLayer',
                text: '你好画布',
                expression: null,
                font: '',
                fontSize: 16,
                fontColor: '#111827',
                angle: 0,
                autowrap: false,
            },
        ])
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        // 锚点 = padding.top 2 + textOrigin.y 22（contentHeight 45 单行）= 24；
        // center：字形盒心 = padding + 行高/2 → padding = 24 − 20/2 = 14
        //（jsdom 无度量走回落 FH = 1.2em）
        expect(el.style.paddingTop).toBe('14px')
        expect(el.style.paddingRight).toBe('5px')
        expect(el.style.textAlign).toBe('center')
    })

    it('命中非文本层/空白处：不进入编辑', () => {
        const editor = makeEditor(imageDoc())
        const mounted = mountOverlay(editor)

        let entered = false
        act(() => {
            entered = mounted.handle.beginAt(layerCenter.x, layerCenter.y)
        })
        expect(entered).toBe(false)
        expect(textareaOf(mounted)).toBeNull()

        act(() => {
            entered = mounted.handle.beginAt(7000, 7000)
        })
        expect(entered).toBe(false)
        expect(editor.store.ui.editing).toBeNull()
    })
})

describe('提交漏斗：四路退出各恰好一步历史', () => {
    it('Escape：提交文本入一步历史，textarea 卸载', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '改好了'
        fireKey(el, { key: 'Escape' })
        await settle()

        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '改好了' })
        expect(editor.store.history).toHaveLength(1)
        expect(editor.store.history[0]!.mergeKey).toBeNull()
        expect(editor.store.ui.editing).toBeNull()
        expect(textareaOf(mounted)).toBeNull()
    })

    it('Ctrl+Enter：提交；plain Enter 不提交（换行交给 textarea 默认）', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '两行'
        fireKey(el, { key: 'Enter' })
        await settle()
        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })

        fireKey(el, { key: 'Enter', ctrlKey: true })
        await settle()
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '两行' })
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()
    })

    it('IME 守卫：合成中（isComposing/keyCode 229）Esc 与 Ctrl+Enter 不提交不退出', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '候选中的文本'
        fireKey(el, { key: 'Escape', isComposing: true })
        fireKey(el, { key: 'Escape', keyCode: 229 })
        fireKey(el, { key: 'Enter', ctrlKey: true, isComposing: true })
        fireKey(el, { key: 'Enter', ctrlKey: true, keyCode: 229 })
        await settle()

        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '你好画布' })
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
        expect(textareaOf(mounted)).not.toBeNull()
    })

    it('画布点按路径（handle.commitEditing）：提交且同一指针继续点选语义', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '点画布提交'
        act(() => {
            mounted.handle.commitEditing()
        })
        await settle()

        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '点画布提交' })
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()
    })

    it('IME 守卫覆盖画布点按分支：合成中 commitEditing 暂存，compositionend 才落', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '合成中点画布'
        act(() => {
            el.dispatchEvent(new Event('compositionstart'))
        })
        act(() => {
            mounted.handle.commitEditing()
        })
        await settle()
        // 意图暂存：不吞预编辑串、不退出编辑
        expect(editor.store.history).toHaveLength(0)
        expect(textareaOf(mounted)).not.toBeNull()

        act(() => {
            el.dispatchEvent(new Event('compositionend'))
        })
        await settle()
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '合成中点画布' })
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()
    })

    it('候选窗 Esc 只取消候选：无提交意图的 compositionend 不提交不退出', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        act(() => {
            el.dispatchEvent(new Event('compositionstart'))
            el.dispatchEvent(new Event('compositionend'))
        })
        await settle()

        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '你好画布' })
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
        expect(textareaOf(mounted)).not.toBeNull()
    })

    it('合成中 blur：延迟提交暂存到 compositionend', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '合成中失焦'
        act(() => {
            el.dispatchEvent(new Event('compositionstart'))
            el.blur()
        })
        await settle()
        // 合成中：blur 延迟提交暂存
        expect(editor.store.history).toHaveLength(0)

        act(() => {
            el.dispatchEvent(new Event('compositionend'))
        })
        await settle()
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '合成中失焦' })
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()
    })

    it('blur：延迟一个宏任务提交（延迟提交语义）', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '失焦提交'
        act(() => {
            el.blur() // DOM blur：焦点真实移出（activeElement → body）
        })
        // 宏任务未到：尚未提交
        expect(editor.store.history).toHaveLength(0)
        await settle()

        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '失焦提交' })
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()
    })

    it('blur 豁免：外部指针交互（属性面板/工具栏）引发的 blur 不提交，编辑会话保持', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        // 模拟点属性面板：宿主外元素上的 pointerdown（窗口捕获）先于 blur
        const outside = document.createElement('button')
        document.body.appendChild(outside)
        act(() => {
            outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
            el.blur()
            outside.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
        })
        await settle()

        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '你好画布' })
        // 编辑会话保持：textarea 仍挂载（blurred），点回画布才提交
        expect(textareaOf(mounted)).not.toBeNull()
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
    })

    it('blur 后焦点落回 textarea：同一宏任务内取消提交', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '回来继续写'
        act(() => {
            el.blur()
            el.focus()
        })
        await settle()

        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
    })
})

describe('空文本提交 = 删除图层', () => {
    it('Esc 提交空文本：图层删除、textarea 卸载，undo 恢复', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = ''
        fireKey(el, { key: 'Escape' })
        await settle()

        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(editor.store.history).toHaveLength(1)
        expect(textareaOf(mounted)).toBeNull()

        act(() => {
            editor.undo()
        })
        expect(editor.store.doc!.layers).toHaveLength(1)
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '你好画布' })
    })
})

describe('zoom 变更：字号视觉恒定、元素不重建、光标 selection 不丢', () => {
    it('缩放后 transform 跟随、同一 textarea 元素、selectionStart/End 保持（非受控 value 不被回写）', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        el.setSelectionRange(2, 4)
        act(() => {
            editor.zoomAt(0, 0, 2)
        })

        // translate 按新 zoom 折算：盒左上 (40,30)、cam 0 → (80px, 60px) scale(2)
        expect(el.style.transform).toBe('translate(80px, 60px) scale(2)')
        // 元素未重建（key 只随路径）：selection 保持
        expect(textareaOf(mounted)).toBe(el)
        expect(el.selectionStart).toBe(2)
        expect(el.selectionEnd).toBe(4)
    })

    it('平移后 translate 跟随（camera 变化实时跟随）', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        act(() => {
            editor.panBy(-10, -20) // cam += (10, 20)/zoom
        })

        expect(el.style.transform).toBe('translate(30px, 10px) scale(1)')
    })
})

describe('会话期 live 联动（ADR 0019）：面板样式/几何写 → 编辑框实时跟随', () => {
    /** 面板同门的权威写（usePropertyPanel.commit 同一内核漏斗与 mergeKey 约定） */
    const spec = (editor: EditorSession, key: readonly string[], value: unknown): void => {
        act(() => {
            editor.updateSpec(['layers', 0], key, value, { mergeKey: `sel:layers.0:${key.join('.')}` })
        })
    }

    it('样式字段写（字号/字色/字体/水平/垂直对齐/行高/内边距/换行）→ textarea 样式即时变化', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        spec(editor, ['fontSize'], 24)
        expect(el.style.fontSize).toBe('24px')
        expect(el.style.lineHeight).toBe('29px') // ceil(24 × 1.2)
        // 元素不重建（key 只随路径）：草稿与光标保持
        expect(textareaOf(mounted)).toBe(el)

        spec(editor, ['fontColor'], '#ff0000')
        expect(el.style.color).toBe('rgb(255, 0, 0)')

        // AC2：URL 字体引用经内核 canvasFontCssFamily 同缝解析注册族名
        spec(editor, ['font'], 'https://fonts.example/hand.ttf')
        expect(el.style.fontFamily).toBe(canvasFontCssFamily('https://fonts.example/hand.ttf'))
        expect(el.style.fontFamily).toContain('canvas-font-')

        spec(editor, ['align', 'horizontal'], 'center')
        expect(el.style.textAlign).toBe('center')

        // 纵向对齐写 → 锚点现算 padding-top（单行、盒高 50）：center 锚
        // trunc(50/2) = 25 → padding-top = 25 − 29/2 = 10.5
        spec(editor, ['align', 'vertical'], 'center')
        expect(el.style.paddingTop).toBe('10.5px')

        // 行高写 → 行盒与锚点折算同步现算：ceil(24 × 1.5) = 36、锚 25 不变
        // → padding-top = 25 − 36/2 = 7
        spec(editor, ['shape', 'lineHeight'], 1.5)
        expect(el.style.lineHeight).toBe('36px')
        expect(el.style.paddingTop).toBe('7px')

        // 内边距写 → 内容盒与锚点随之现算：内容高 trunc(50−3) = 47、
        // 锚 = 1 + trunc(47/2) = 24 → padding-top = 24 − 18 = 6
        spec(editor, ['shape', 'padding'], { top: 1, bottom: 2, left: 8, right: 3 })
        expect(el.style.paddingLeft).toBe('8px')
        expect(el.style.paddingTop).toBe('6px')

        spec(editor, ['autowrap'], true)
        expect(el.style.whiteSpace).toBe('pre-wrap')
    })

    it('位置/尺寸写 → 编辑框几何实时跟随', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)

        spec(editor, ['position', 'x'], 90)
        spec(editor, ['shape', 'width'], 200)

        expect(el.style.transform).toBe('translate(90px, 30px) scale(1)')
        expect(el.style.width).toBe('200px')
    })

    it('键入模拟（零文档变更）→ 布局与纵向锚点零变化', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = enterEditing(mounted)
        const before = {
            transform: el.style.transform,
            width: el.style.width,
            height: el.style.height,
            paddingTop: el.style.paddingTop,
            lineHeight: el.style.lineHeight,
        }

        el.value = '键入了很多很多文字'
        fireKey(el, { key: 'a' })
        await settle()

        // live 文本只住 textarea 草稿不落文档：零历史、文档文本不动
        expect(editor.store.history).toHaveLength(0)
        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '你好画布' })
        // 布局与纵向锚点零变化（锚点不随键入跳动）
        expect(el.style.transform).toBe(before.transform)
        expect(el.style.width).toBe(before.width)
        expect(el.style.height).toBe(before.height)
        expect(el.style.paddingTop).toBe(before.paddingTop)
        expect(el.style.lineHeight).toBe(before.lineHeight)
    })
})

describe('表达式语法诊断提示条（shared useExpressionDiagnostics 同缝接线）', () => {
    /** 表达式标记层（text = expression 镜像）：初值即含语法错（格式串缺收尾引号） */
    const brokenExpr = "{{row.name}} {{date(row.d, 'YYYY)}}"
    const exprDoc = (x = 200, y = 100): Canvas['layers'] => [
        {
            ...base,
            position: { anchor: 'top-left', x, y },
            type: 'TextLayer',
            text: brokenExpr,
            expression: brokenExpr,
            font: '',
            fontSize: 16,
            fontColor: '#111827',
            angle: 0,
            autowrap: false,
        },
    ]

    async function enterEditingByPath(mounted: Mounted): Promise<HTMLTextAreaElement> {
        let entered = false
        act(() => {
            entered = mounted.handle.beginTextEdit(['layers', 0])
        })
        expect(entered).toBe(true)
        return textareaOf(mounted)!
    }

    it('表达式态会话初值即含语法错：提示条在场（文案 + 挂工具条左端、背离图层盒一侧上方）', async () => {
        const editor = makeEditor(exprDoc())
        const mounted = mountOverlay(editor)
        await enterEditingByPath(mounted)
        await settle()

        const hint = mounted.container.querySelector<HTMLElement>('.cn-text-overlay__diagnostic')
        expect(hint).not.toBeNull()
        expect(hint!.textContent).toBe('表达式语法错误：字符串字面量未闭合')
        // 工具条（stub 240×28）：盒 (200,100,100,50) 上缘中点 (250,100) → 条位
        // (130,68)；诊断条左端对齐工具条左端、底边对工具条上缘上方 4px
        expect(hint!.style.left).toBe('130px')
        expect(hint!.style.top).toBe('64px')
        expect(hint!.style.transform).toBe('translateY(-100%)')
    })

    it('图层框贴画布上缘：工具条翻框下缘，诊断条翻转随动（挂条下缘外侧下方）', async () => {
        const editor = makeEditor(exprDoc(200, 20))
        const mounted = mountOverlay(editor)
        await enterEditingByPath(mounted)
        await settle()

        const hint = mounted.container.querySelector<HTMLElement>('.cn-text-overlay__diagnostic')
        expect(hint).not.toBeNull()
        // 锚上y 20 放不下 → 工具条翻下（top = 70+4 = 74）；诊断条随之挂条下缘下方
        expect(hint!.style.left).toBe('130px')
        expect(hint!.style.top).toBe('106px')
        expect(hint!.style.transform).toBe('')
    })

    it('修好语法：提示条消失', async () => {
        const editor = makeEditor(exprDoc())
        const mounted = mountOverlay(editor)
        const el = await enterEditingByPath(mounted)

        el.value = "{{row.name}} {{date(row.d, 'YYYY')}}"
        fireInput(el)
        await settle()

        expect(mounted.container.querySelector('.cn-text-overlay__diagnostic')).toBeNull()
    })

    it('静态会话不提示（无表达式标记）', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        await enterEditingByPath(mounted)
        await settle()

        expect(mounted.container.querySelector('.cn-text-overlay__diagnostic')).toBeNull()
    })
})

describe('草稿接管（会话内容独占）：旁门内容写 → textarea 全量接管新值', () => {
    it('查找替换命中编辑层：textarea 草稿被替换为文档新值（替换结果出现在正在编辑的框里）', async () => {
        const editor = makeEditor(docWithText('证书甲姓名'))
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)
        // 用户先键入草稿（live 文本不落文档）
        el.value = '用户正在打字'

        act(() => {
            editor.setFindQuery('证书')
            editor.setFindReplacement('奖状')
            expect(editor.replaceAll()).toBe(1)
        })
        await settle()

        // 全量接管：草稿 = 文档新值（用户未提交的键入被接管覆盖——独占语义）
        expect(el.value).toBe('奖状甲姓名')
        expect(editor.store.doc!.layers[0]).toMatchObject({ type: 'TextLayer', text: '奖状甲姓名' })

        // 接管后退出：串与文档一致零提交步（接管步即唯一一步历史）
        fireKey(el, { key: 'Escape' })
        await settle()
        expect(editor.store.history).toHaveLength(1)
        expect(editor.store.ui.editing).toBeNull()
    })

    it('pill 翻标志（非内容写）不接管：textarea 草稿保持', async () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        const el = await enterEditing(mounted)

        el.value = '草稿{{'
        act(() => {
            editor.toggleDataMode(['layers', 0])
        })
        await settle()

        expect(el.value).toBe('草稿{{')
        expect(editor.store.ui.editing).toMatchObject({ expression: true })
    })
})

describe('工具条随编辑会话开合与定位（ADR 0019 屏幕恒定尺寸）', () => {
    it('非编辑态不渲染工具条；编辑态挂载（图层框上缘中点上方，间隙 4px；水平钳制）', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        expect(mounted.container.querySelector('[data-edit-toolbar]')).toBeNull()

        enterEditing(mounted)

        const toolbar = mounted.container.querySelector<HTMLElement>('[data-edit-toolbar]')!
        expect(toolbar).not.toBeNull()
        // 工具条（stub 240×28）：盒 (40,30,100,50) 上缘中点 (90,30)——30−4−28 < 0 翻框下缘
        expect(toolbar.style.top).toBe('84px') // (30+50) + 4
        expect(toolbar.style.left).toBe('0px') // 90 − 120 钳 0
    })

    it('图层框离上缘充分：工具条悬挂上缘中点上方（间隙 4px、居中）', () => {
        const editor = makeEditor([
            { ...base, position: { anchor: 'top-left' as const, x: 200, y: 100 }, type: 'TextLayer', text: '你好画布', expression: null, font: '', fontSize: 16, fontColor: '#111827', angle: 0, autowrap: false },
        ])
        const mounted = mountOverlay(editor)
        act(() => {
            expect(mounted.handle.beginAt(200 + 50, 100 + 25)).toBe(true)
        })
        expect(textareaOf(mounted)).not.toBeNull()

        const toolbar = mounted.container.querySelector<HTMLElement>('[data-edit-toolbar]')!
        // 锚 (250,100)：上缘放得下（100−4−28 ≥ 0）→ top 68；水平居中 250−120 = 130
        expect(toolbar.style.top).toBe('68px')
        expect(toolbar.style.left).toBe('130px')
    })

    it('zoom 2×：锚点随缩放折算、条尺寸恒定（无 scale 变换）', () => {
        const editor = makeEditor(docWithText('你好画布').map((layer) => ({
            ...layer,
            position: { anchor: 'top-left' as const, x: 200, y: 100 },
        })))
        const mounted = mountOverlay(editor)
        act(() => {
            expect(mounted.handle.beginAt(200 + 50, 100 + 25)).toBe(true)
        })
        const toolbar = mounted.container.querySelector<HTMLElement>('[data-edit-toolbar]')!
        expect(toolbar.style.top).toBe('68px')

        act(() => {
            editor.zoomAt(0, 0, 2)
        })
        // 锚 (250,100) 折算 zoom 2 → (500,200)；上缘放不下（200−4−28−28…）——
        // 200−4−28 = 168 ≥ 0 仍上挂：top = 200−4−28 = 168；left = 500−120 = 380
        expect(toolbar.style.top).toBe('168px')
        expect(toolbar.style.left).toBe('380px')
    })

    it('ownsEventTarget 覆盖 textarea、工具条根与内部钮，外部元素除外', () => {
        const editor = makeEditor(doc())
        const mounted = mountOverlay(editor)
        enterEditing(mounted)

        const textarea = textareaOf(mounted)!
        const toolbar = mounted.container.querySelector('[data-edit-toolbar]')!
        const outside = document.createElement('div')
        document.body.appendChild(outside)

        expect(mounted.handle.ownsEventTarget(textarea)).toBe(true)
        expect(mounted.handle.ownsEventTarget(toolbar)).toBe(true)
        expect(mounted.handle.ownsEventTarget(toolbar.querySelector('button'))).toBe(true)
        expect(mounted.handle.ownsEventTarget(outside)).toBe(false)
        expect(mounted.handle.isEditing()).toBe(true)
    })
})
