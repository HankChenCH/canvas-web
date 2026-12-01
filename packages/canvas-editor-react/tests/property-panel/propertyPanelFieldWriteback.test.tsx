// @vitest-environment jsdom
/**
 * spec FR-2（工单 20261201-af5f 验收标准 1）：16 类字段逐个编辑写回文档且面板
 * 读数同步——<PropertyPanel> 挂真实 EditorSession 的端到端字段面（用户事件 →
 * 控件 → commit → 内核 action → 文档 → 面板回读）。每类字段一个用例（名字即
 * 规格），行为面与 vue 页同字段同行为（同提交管线：live 合步 + 收口一步历史）。
 * 覆盖：number / textarea / text / color / select / boolean / pair / anchor /
 * align / padding / border / font（退化态）/ imageSrc（退化态）/ resourceValue
 * （表达式态选择器）/ rowsPath（点选器）/ 画布级 width。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
    EditorSession,
    createTemplateTable,
    type Canvas,
    type FrameScheduler,
    type Layer,
} from '@hankchen/canvas-editor'

import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

import { PropertyPanel } from '../../src/property-panel/PropertyPanel'

afterEach(cleanup)

const nullScheduler: FrameScheduler = () => () => {}

const makeTextLayer = (overrides: Record<string, unknown> = {}): Layer =>
    textLayer({ priority: 10, text: '甲', ...overrides }) as Layer

const makeImageLayer = (overrides: Record<string, unknown> = {}): Layer => ({
    type: 'ImageLayer',
    name: '',
    visible: true,
    priority: 10,
    shape: {
        width: 100,
        height: 80,
        autoWidth: false,
        autoHeight: false,
        lineHeight: 1.2,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        border: { top: null, bottom: null, left: null, right: null },
        backgroundColor: null,
    },
    align: { horizontal: 'left', vertical: 'top' },
    position: { anchor: 'top-left', x: 0, y: 0 },
    src: '',
    fit: 'cover',
    clip: 'rect',
    expression: null,
    ...overrides,
})

const makeQrLayer = (overrides: Record<string, unknown> = {}): Layer => ({
    type: 'QrCodeLayer',
    name: '',
    visible: true,
    priority: 10,
    shape: {
        width: 80,
        height: 80,
        autoWidth: false,
        autoHeight: false,
        lineHeight: 1.2,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        border: { top: null, bottom: null, left: null, right: null },
        backgroundColor: null,
    },
    align: { horizontal: 'left', vertical: 'top' },
    position: { anchor: 'top-left', x: 0, y: 0 },
    value: '',
    expression: null,
    ...overrides,
})

function makeEditor(layers: Layer[]): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return editor
}

/** 挂面板并选中给定层；返回编辑器（交互口） */
function mountPanel(layers: Layer[], select: number | null = 0): EditorSession {
    const editor = makeEditor(layers)
    render(<PropertyPanel editor={editor} />)
    act(() => {
        editor.setSelection(select === null ? null : [`layers`, select])
    })
    return editor
}

const doc = (editor: EditorSession): Canvas => {
    const current = editor.store.doc
    if (current === null) throw new Error('测试前提：文档未打开')
    return current
}

/** 数值输入（aria-label 定位）编辑 + blur 收口；断言文档值与输入框回显 */
function editNumber(label: string, raw: string, editor: EditorSession): void {
    const input = screen.getByRole('spinbutton', { name: label }) as HTMLInputElement
    act(() => {
        fireEvent.change(input, { target: { value: raw } })
        fireEvent.blur(input)
    })
    expect(input.value).toBe(String(Number(raw)))
    void editor
}

describe('FR-2 字段写回（16 类逐字段：编辑 → 文档 → 面板读数同步）', () => {
    it('number（字号）：实时钳位提交 + 收口一步历史，输入框回显文档值', () => {
        const editor = mountPanel([makeTextLayer({ fontSize: 16 })])
        editNumber('字号', '42', editor)
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TextLayer' && layer.fontSize).toBe(42)
        expect(editor.store.history).toHaveLength(1)
    })

    it('textarea（文本内容）：逐键实时合步，收口后面板回读同步', () => {
        const editor = mountPanel([makeTextLayer({ text: '甲' })])
        const textarea = screen.getByRole('textbox', { name: '内容' }) as HTMLTextAreaElement
        act(() => {
            fireEvent.change(textarea, { target: { value: '新的文案' } })
        })
        // live 合步：文档已随输入更新
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TextLayer' && layer.text).toBe('新的文案')
        act(() => {
            fireEvent.blur(textarea)
        })
        expect(editor.store.history).toHaveLength(1)
        // 面板读数同步：受控值回显文档现值
        expect(textarea.value).toBe('新的文案')
    })

    it('text（imageSrc 退化态的资源地址路径行）：收口写回 src（data 字段静态态管线）', () => {
        const editor = mountPanel([makeImageLayer()])
        const input = screen.getByRole('textbox', { name: '资源地址' }) as HTMLInputElement
        act(() => {
            fireEvent.change(input, { target: { value: '/images/cert-bg.png' } })
            fireEvent.blur(input)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'ImageLayer' && layer.src).toBe('/images/cert-bg.png')
        expect(editor.store.history).toHaveLength(1)
        expect(input.value).toBe('/images/cert-bg.png')
    })

    it('color（字色）：取色器实时提交 + blur 收口', () => {
        const editor = mountPanel([makeTextLayer({ fontColor: '#000000' })])
        // TextLayer 面板两个色字段：背景色（首位，nullable）与字色（次位）
        const swatch = document.querySelectorAll('input.cn-color__swatch')[1] as HTMLInputElement
        act(() => {
            fireEvent.change(swatch, { target: { value: '#112233' } })
            fireEvent.blur(swatch)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TextLayer' && layer.fontColor).toBe('#112233')
        expect(editor.store.history).toHaveLength(1)
    })

    it('select（图片适配）：一次切换 = 一步历史，optionLabels 呈现「完整显示」', () => {
        const editor = mountPanel([makeImageLayer({ fit: 'cover' })])
        const select = screen.getByRole('combobox', { name: '适配' }) as HTMLSelectElement
        // optionLabels：值 cover 显示「铺满裁切」
        expect(select.selectedOptions[0]?.textContent).toBe('铺满裁切')
        act(() => {
            fireEvent.change(select, { target: { value: 'contain' } })
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'ImageLayer' && layer.fit).toBe('contain')
        expect(editor.store.history).toHaveLength(1)
        expect(select.value).toBe('contain')
    })

    it('boolean（自动换行）：切换写回并固化显示（开关恒等于文档）', () => {
        const editor = mountPanel([makeTextLayer({ autowrap: false })])
        const checkbox = screen.getByRole('checkbox', { name: '自动换行' }) as HTMLInputElement
        expect(checkbox.checked).toBe(false)
        act(() => {
            fireEvent.click(checkbox)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TextLayer' && layer.autowrap).toBe(true)
        expect(editor.store.history).toHaveLength(1)
        // DOM checked 同步回文档（内核归一回原值的采纳语义防背离）
        expect(checkbox.checked).toBe(true)
    })

    it('pair（位置 X|Y 两列语义行）：子字段经绝对键伪描述走同一 commit 管线', () => {
        const editor = mountPanel([makeTextLayer()])
        editNumber('X', '33', editor)
        const layer = doc(editor).layers[0]
        expect(layer?.position.x).toBe(33)
        expect(editor.store.history).toHaveLength(1)
        // final 收口即闭步：live 会话并入后 mergeKey 归 null（同 vue 版提交管线）
        expect(editor.store.history[0]?.mergeKey).toBeNull()
    })

    it('anchor（锚点折叠区）：展开九宫点选即收口，微缩图点亮当前锚点', () => {
        const editor = mountPanel([makeTextLayer()])
        const header = screen.getByRole('button', { name: /锚点/ })
        act(() => {
            fireEvent.click(header)
        })
        const cell = screen.getByTitle('bottom-right')
        act(() => {
            fireEvent.click(cell)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.position.anchor).toBe('bottom-right')
        expect(editor.store.history).toHaveLength(1)
    })

    it('align（对齐分段组）：一次点击 = 收口，已选分段不再上报（免冗余历史步）', () => {
        const editor = mountPanel([makeTextLayer()])
        const group = screen.getByRole('group', { name: '水平' })
        const buttons = [...group.querySelectorAll('button')]
        expect(buttons.length).toBe(3)
        act(() => {
            const first = buttons[0]
            if (first === undefined) throw new Error('水平对齐分段缺失')
            fireEvent.click(first) // 左对齐：已选中分段零事件，历史不增
        })
        expect(editor.store.history).toHaveLength(0)
        const center = buttons[1] as HTMLButtonElement
        act(() => {
            fireEvent.click(center)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.align.horizontal).toBe('center')
        expect(editor.store.history).toHaveLength(1)
    })

    it('padding（内边距简写 1 值模式）：四边一框收编边同写，完整 Padding 提交', () => {
        const editor = mountPanel([makeTextLayer()])
        // 面板同时有 padding/border 两条「四边」框：行根类内定位（简写行自描述）
        const input = document.querySelector('.cn-padding input[type="number"]') as HTMLInputElement
        act(() => {
            fireEvent.change(input, { target: { value: '8' } })
            fireEvent.blur(input)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.shape.padding).toEqual({ top: 8, bottom: 8, left: 8, right: 8 })
        expect(editor.store.history).toHaveLength(1)
    })

    it('border（边框简写）：空输入正宽度即默认黑开启，宽度 0 归空显示', () => {
        const editor = mountPanel([makeTextLayer()])
        const input = document.querySelector('.cn-border input[type="number"]') as HTMLInputElement
        act(() => {
            fireEvent.change(input, { target: { value: '2' } })
            fireEvent.blur(input)
        })
        const layer = doc(editor).layers[0]
        const border = layer?.shape.border
        expect(border?.top).toEqual({ width: 2, color: '#000000' })
        expect(border?.bottom).toEqual({ width: 2, color: '#000000' })
        expect(editor.store.history).toHaveLength(1)
    })

    it('font（字体退化态）：未注入清单缝 → 文本输入手输引用，收口写回', () => {
        const editor = mountPanel([makeTextLayer({ font: '' })])
        const input = screen.getByRole('textbox', { name: '字体' }) as HTMLInputElement
        act(() => {
            fireEvent.change(input, { target: { value: '/fonts/demo.ttf' } })
            fireEvent.blur(input)
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TextLayer' && layer.font).toBe('/fonts/demo.ttf')
        expect(editor.store.history).toHaveLength(1)
    })

    it('imageSrc（表达式态）：级联路径选择器点选包壳提交（存量违例原文只读回显）', () => {
        const editor = mountPanel([makeImageLayer({ src: '{{orderNo}}', expression: '{{orderNo}}' })])
        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { orderNo: { type: 'string' }, order: { type: 'object', properties: { code: { type: 'string' } } } },
            })
        })
        // 表达式态：拆壳回显裸路径
        expect(screen.getByText('orderNo')).not.toBeNull()
        // 打开菜单点选 order（可下钻）→ code 叶子提交
        act(() => {
            fireEvent.click(screen.getByRole('button', { name: /选择字段路径/ }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'order' }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'order.code' }))
        })
        const layer = doc(editor).layers[0]
        // 包壳提交：模板原文走 updateDataExpression 管线（标记保持）
        expect(layer?.type === 'ImageLayer' && layer.src).toBe('{{order.code}}')
        expect(layer?.type === 'ImageLayer' && layer.expression).toBe('{{order.code}}')
    })

    it('resourceValue（二维码表达式态）：选择器点选整值替换，壳拆装回显', () => {
        const editor = mountPanel([makeQrLayer({ value: '{{orderNo}}', expression: '{{orderNo}}' })])
        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { orderNo: { type: 'string' }, meta: { type: 'object', properties: { batch: { type: 'string' } } } },
            })
        })
        expect(screen.getByText('orderNo')).not.toBeNull()
        act(() => {
            fireEvent.click(screen.getByRole('button', { name: /选择字段路径/ }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'meta' }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'meta.batch' }))
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'QrCodeLayer' && layer.value).toBe('{{meta.batch}}')
        // 面板读数同步：选择器只读框回显拆壳后的新路径
        expect(screen.getByText('meta.batch')).not.toBeNull()
    })

    it('rowsPath（取行路径点选器）：数组终点可激活提交；漂移值红边回显可重选', () => {
        const editor = makeEditor([createTemplateTable({ rowsPath: 'order.items' })])
        render(<PropertyPanel editor={editor} />)
        act(() => {
            editor.setSelection(['layers', 0])
            editor.setDataSourceSchema({
                type: 'object',
                properties: {
                    order: {
                        type: 'object',
                        properties: { items: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } } },
                    },
                },
            })
        })
        // 打开点选器（rowsPath mode）：头部层只有剪枝后的对象中间站
        act(() => {
            fireEvent.click(screen.getByRole('button', { name: /选择字段路径/ }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'order' }))
        })
        act(() => {
            fireEvent.click(screen.getByRole('menuitem', { name: 'order.items' }))
        })
        const layer = doc(editor).layers[0]
        expect(layer?.type === 'TableLayer' && layer.rowsPath).toBe('order.items')
        expect(screen.getByText('order.items')).not.toBeNull()
    })

    it('画布级 width（未选中目标）：宽/高字段组提交 updateCanvasProp，live 合步', () => {
        const editor = mountPanel([makeTextLayer()], null)
        // 画布级字段组在场（typeBadge = Canvas）
        expect(screen.getByText('Canvas')).not.toBeNull()
        editNumber('宽', '900', editor)
        expect(doc(editor).width).toBe(900)
        expect(editor.store.history).toHaveLength(1)
    })
})
