// @vitest-environment jsdom
/**
 * StatusBar 组件集成测试（spec FR-4，工单 20261201-bbc9 验收标准 2）：读数随
 * store/prop 实时更新，行为与 vue 页同段同读数（vue 版 statusBar.mount 测试镜像）。
 * - 缩放百分比：ui.viewport 分支通知驱动（含四舍五入取整）；
 * - 选中图层路径：ui.selection 分支驱动 + formatLayerPath 展示；无选择回落文案；
 * - 物化进行数：宿主注入 prop，>0 显示该段、归零隐藏；
 * - 坐标尺寸段：组件内部由文档 position + layerBoxAt 解析盒计算，随选择出现/
 *   未选中隐藏，拖动文档事务实时联动；
 * - 资源/保存/反馈段：宿主注入 prop（资源就绪/保存态/动作结果），缺省隐藏；
 * - schema 声明态段：组件直读 ui 分支（已注入顶层 N 键 / 被拒带明细 / 未注入）；
 * - 缩放控件五项动作与收起；「快捷键」段按钮开帮助面板单例；瞬时反馈包内补位。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { useShortcutsHelp, type ShortcutsHelp } from '../../src/shared/useShortcutsHelp'
import { useTransientFeedback, type TransientFeedback } from '../../src/shared/useTransientFeedback'
import { StatusBar } from '../../src/status-bar/StatusBar'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

afterEach(cleanup)

const nullScheduler: FrameScheduler = () => () => {}

// hook 捕获壳：单例动作只能在组件体内经 hook 取得（React hook 纪律），空探针把
// api 捕到模块变量供用例驱动
let capturedHelp: ShortcutsHelp | null = null
let capturedFeedback: TransientFeedback | null = null

function SingletonProbe(): ReactNode {
    capturedHelp = useShortcutsHelp()
    capturedFeedback = useTransientFeedback()
    return null
}

function help(): ShortcutsHelp {
    if (capturedHelp === null) throw new Error('SingletonProbe 未挂载')
    return capturedHelp
}

function feedback(): TransientFeedback {
    if (capturedFeedback === null) throw new Error('SingletonProbe 未挂载')
    return capturedFeedback
}

function mountProbe(): void {
    render(<SingletonProbe />)
}

beforeEach(() => {
    mountProbe()
    act(() => {
        help().close()
    })
})

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
    return editor
}

interface BarProps {
    pendingCount?: number
    resourceNote?: string
    saveState?: 'dirty' | 'clean'
    feedback?: string
}

function renderBar(editor: EditorSession, barProps: BarProps = {}): void {
    render(<StatusBar editor={editor} pendingCount={barProps.pendingCount} resourceNote={barProps.resourceNote} saveState={barProps.saveState} feedback={barProps.feedback} />)
}

const query = (hook: string): HTMLElement | null => document.querySelector(`[data-${hook}]`)

async function openZoomMenu(editor: EditorSession): Promise<void> {
    editor.setSurfaceSize(800, 600)
    renderBar(editor)
    const trigger = query('zoom')
    if (trigger === null) throw new Error('data-zoom 触发钮未渲染')
    fireEvent.click(trigger)
    await act(async () => {})
}

describe('StatusBar：缩放百分比读数', () => {
    it('随视口分支实时更新（zoom 1.5 → 150%）', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('zoom')?.textContent).toBe('100%')

        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 1.5 })
        })
        expect(query('zoom')?.textContent).toBe('150%')
    })

    it('取整：zoom 0.755 → 76%', async () => {
        const editor = makeEditor()
        renderBar(editor)
        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 0.755 })
        })
        expect(query('zoom')?.textContent).toBe('76%')
    })
})

describe('StatusBar：选中图层路径读数', () => {
    it('随选择分支实时更新：根层/格内容路径格式化', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('selection')?.textContent).toBe('未选中图层')

        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(query('selection')?.textContent).toBe('图层 0')

        // 无该路径的文档层也无妨——读数只格式化路径本身（vue 版同例）
        act(() => {
            editor.setSelection(['layers', 0, 'rows', 2, 'cells', 1, 'content'])
        })
        expect(query('selection')?.textContent).toBe('图层 0 · 行 2 · 格 1 · 格内容')
    })

    it('打开文档复位选择后回落「未选中图层」', async () => {
        const editor = makeEditor()
        act(() => {
            editor.setSelection(['layers', 0])
        })
        renderBar(editor)
        expect(query('selection')?.textContent).toBe('图层 0')

        act(() => {
            editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        })
        expect(query('selection')?.textContent).toBe('未选中图层')
    })
})

describe('StatusBar：物化进行数（宿主注入）', () => {
    it('>0 显示该段，归零后隐藏', () => {
        const editor = makeEditor()
        const { rerender } = render(<StatusBar editor={editor} pendingCount={3} />)
        expect(query('pending')?.textContent).toBe('物化中 3')

        rerender(<StatusBar editor={editor} pendingCount={0} />)
        expect(query('pending')).toBeNull()
    })

    it('缺省 0：无物化段', () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('pending')).toBeNull()
    })
})

describe('StatusBar：坐标尺寸段（组件内部计算）', () => {
    it('未选中隐藏，选中后出现：x/y/锚点读文档 position，宽高读解析盒', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('geometry')).toBeNull()

        act(() => {
            editor.setSelection(['layers', 0])
        })
        // 缺省夹具：position {x:0, y:0, anchor:'top-left'}，shape 100×50
        expect(query('geometry')?.textContent).toBe('x=0 y=0 · 100×50 · 左上锚')
    })

    it('锚点与小数取整：bottom-right + 浮点 position 按整数展示', async () => {
        const editor = new EditorSession({ scheduleFrame: nullScheduler })
        editor.openDocument({
            width: 800,
            height: 600,
            background: null,
            layers: [textLayer({ position: { anchor: 'bottom-right', x: 120.4, y: 80.6 } })],
        })
        renderBar(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(query('geometry')?.textContent).toBe('x=120 y=81 · 100×50 · 右下锚')
    })

    it('拖动文档事务实时联动（无需选择变更）', async () => {
        const editor = makeEditor()
        renderBar(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            editor.beginDrag(['layers', 0], 0, 0)
            editor.dragTo(30.6, 40.4)
        })
        expect(query('geometry')?.textContent).toBe('x=31 y=40 · 100×50 · 左上锚')

        act(() => {
            editor.endDrag()
        })
        expect(query('geometry')?.textContent).toBe('x=31 y=40 · 100×50 · 左上锚')
    })

    it('打开文档复位选择后隐藏', async () => {
        const editor = makeEditor()
        act(() => {
            editor.setSelection(['layers', 0])
        })
        renderBar(editor)
        expect(query('geometry')).not.toBeNull()

        act(() => {
            editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        })
        expect(query('geometry')).toBeNull()
    })
})

describe('StatusBar：资源状态段（宿主注入）', () => {
    it('缺省隐藏，随 resourceNote 出现/更新/消失', () => {
        const editor = makeEditor()
        const { rerender } = render(<StatusBar editor={editor} />)
        expect(query('resource')).toBeNull()

        rerender(<StatusBar editor={editor} resourceNote="资源物化中（在途 2）…" />)
        expect(query('resource')?.textContent).toBe('资源物化中（在途 2）…')

        rerender(<StatusBar editor={editor} resourceNote="" />)
        expect(query('resource')).toBeNull()
    })
})

describe('StatusBar：保存态段（宿主注入）', () => {
    it('缺省隐藏，dirty 显示 ● 未保存；clean 显示 ○ 已保存', () => {
        const editor = makeEditor()
        const { rerender } = render(<StatusBar editor={editor} />)
        expect(query('save')).toBeNull()

        rerender(<StatusBar editor={editor} saveState="dirty" />)
        expect(query('save')?.textContent).toBe('● 未保存')

        rerender(<StatusBar editor={editor} saveState="clean" />)
        expect(query('save')?.textContent).toBe('○ 已保存')
    })
})

describe('StatusBar：schema 声明态段（组件直读 ui 分支）', () => {
    it('未注入显示未注入，注入后显示顶层键数，清除后回落', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('schema')?.textContent).toBe('schema 未注入')

        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: {
                    orderNo: { type: 'string', description: '订单编号' },
                    assets: { type: 'object', properties: { banner: { type: 'string' } } },
                    order: { type: 'object', properties: { items: { type: 'array' } } },
                },
            })
        })
        expect(query('schema')?.textContent).toBe('schema 已注入顶层 3 键')

        act(() => {
            editor.setDataSourceSchema(null)
        })
        expect(query('schema')?.textContent).toBe('schema 未注入')
    })

    it('声明被拒显示拒绝明细（与未注入分明），再注入合法声明恢复键数读数', async () => {
        const editor = makeEditor()
        renderBar(editor)

        // 开放映射（ADR 0020 前合法契约）注入被拒：读数带教学明细
        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { name: { type: 'string' } },
                additionalProperties: true,
            })
        })
        expect(query('schema')?.textContent).toContain('schema 声明被拒')
        expect(query('schema')?.textContent).toContain('additionalProperties')

        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { orderNo: { type: 'string' } },
            })
        })
        expect(query('schema')?.textContent).toBe('schema 已注入顶层 1 键')
    })
})

describe('StatusBar：缩放控件（弹层菜单五项）', () => {
    beforeEach(() => {
        act(() => {
            help().close()
        })
    })

    it('% 段可点击：弹层菜单五项齐现（role=menu 归底座；data-zoom-* 钩子经 item dataAttrs 透传）', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('dropdown-menu')).toBeNull()

        const trigger = query('zoom')
        if (trigger === null) throw new Error('data-zoom 触发钮未渲染')
        fireEvent.click(trigger)
        await act(async () => {})

        const menu = query('dropdown-menu')
        expect(menu).not.toBeNull()
        expect(menu?.getAttribute('role')).toBe('menu')
        expect(trigger.getAttribute('aria-expanded')).toBe('true')
        for (const hook of ['data-zoom-100', 'data-zoom-fit', 'data-zoom-fit-selection', 'data-zoom-in', 'data-zoom-out']) {
            expect(document.querySelector(`[${hook}]`)).not.toBeNull()
        }
    })

    it('分发：放大 = 视口中心 ×1.25，缩小 = ÷1.25，读数联动', async () => {
        const editor = makeEditor()
        await openZoomMenu(editor)

        const zoomIn = document.querySelector('[data-zoom-in]')
        if (zoomIn === null) throw new Error('data-zoom-in 未渲染')
        fireEvent.click(zoomIn)
        await act(async () => {})
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1.25, 9)
        expect(query('zoom')?.textContent).toBe('125%')

        // 菜单已随分发收起，重开再缩小
        const trigger = query('zoom')
        if (trigger === null) throw new Error('data-zoom 触发钮未渲染')
        fireEvent.click(trigger)
        await act(async () => {})
        const zoomOut = document.querySelector('[data-zoom-out]')
        if (zoomOut === null) throw new Error('data-zoom-out 未渲染')
        fireEvent.click(zoomOut)
        await act(async () => {})
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1, 9)
        expect(query('zoom')?.textContent).toBe('100%')
    })

    it('分发：100% 复位（视口中心为锚、平移不跳变）', async () => {
        const editor = makeEditor()
        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 2 })
        })
        await openZoomMenu(editor)
        const centerSceneBefore = editor.toScenePoint(400, 300)

        const zoom100 = document.querySelector('[data-zoom-100]')
        if (zoom100 === null) throw new Error('data-zoom-100 未渲染')
        fireEvent.click(zoom100)
        await act(async () => {})
        expect(editor.store.ui.viewport.zoom).toBe(1)
        expect(editor.toScenePoint(400, 300)).toEqual(centerSceneBefore)
        expect(query('zoom')?.textContent).toBe('100%')
    })

    it('分发：适应画布整页可见；适应选区按选中盒放大', async () => {
        const editor = makeEditor()
        act(() => {
            editor.zoomAt(100, 100, 3)
        })
        await openZoomMenu(editor)

        const fit = document.querySelector('[data-zoom-fit]')
        if (fit === null) throw new Error('data-zoom-fit 未渲染')
        fireEvent.click(fit)
        await act(async () => {})
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1, 9) // 800×600 画布配 800×600 表面
        expect(query('zoom')?.textContent).toBe('100%')

        act(() => {
            editor.setSelection(['layers', 0]) // 缺省盒 100×50 → fit 后放大（上限 8）
        })
        const trigger = query('zoom')
        if (trigger === null) throw new Error('data-zoom 触发钮未渲染')
        fireEvent.click(trigger)
        await act(async () => {})
        const fitSelection = document.querySelector('[data-zoom-fit-selection]')
        if (fitSelection === null) throw new Error('data-zoom-fit-selection 未渲染')
        fireEvent.click(fitSelection)
        await act(async () => {})
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(8, 9)
        expect(query('zoom')?.textContent).toBe('800%')
    })

    it('收菜单：点项即收；点外收；Escape 收', async () => {
        const editor = makeEditor()
        await openZoomMenu(editor)
        expect(query('dropdown-menu')).not.toBeNull()

        // 点外（window pointerdown）收
        act(() => {
            document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        })
        expect(query('dropdown-menu')).toBeNull()

        // 重开后 Escape 收
        const trigger = query('zoom')
        if (trigger === null) throw new Error('data-zoom 触发钮未渲染')
        fireEvent.click(trigger)
        await act(async () => {})
        expect(query('dropdown-menu')).not.toBeNull()
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(query('dropdown-menu')).toBeNull()

        // 重开后点项分发即收
        fireEvent.click(trigger)
        await act(async () => {})
        const zoomIn = document.querySelector('[data-zoom-in]')
        if (zoomIn === null) throw new Error('data-zoom-in 未渲染')
        fireEvent.click(zoomIn)
        await act(async () => {})
        expect(query('dropdown-menu')).toBeNull()
    })

    it('未打开时不触发收菜单监听：Escape 落在注册表外原样放行', () => {
        const editor = makeEditor()
        renderBar(editor)
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(query('dropdown-menu')).toBeNull()
    })
})

describe('StatusBar：「快捷键」段按钮（帮助面板第二入口）', () => {
    beforeEach(() => {
        act(() => {
            help().close()
        })
    })

    it('点击开帮助面板单例态，再点收（与 ⌘/ 入口共享同一 open）', () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('help')?.textContent).toBe('快捷键')

        const button = query('help')
        if (button === null) throw new Error('data-help 未渲染')
        fireEvent.click(button)
        expect(help().open).toBe(true)

        fireEvent.click(button)
        expect(help().open).toBe(false)
    })

    // 平台文案（jsdom navigator.platform 为空 → win 文本系；mac 用 navigator 桩）
    const withNavigator = (nav: Record<string, unknown>, run: () => void): void => {
        const original = window.navigator
        Object.defineProperty(window, 'navigator', { value: nav, configurable: true })
        try {
            run()
        } finally {
            Object.defineProperty(window, 'navigator', { value: original, configurable: true })
        }
    }

    it('tooltip 键位提示按平台渲染：缺省 win 文本系（Ctrl+/）', () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('help')?.getAttribute('title')).toBe('快捷键帮助（Ctrl+/）')
    })

    it('tooltip 键位提示按平台渲染：mac 形态（⌘/）', () => {
        withNavigator({ platform: 'MacIntel' }, () => {
            renderBar(makeEditor())
            expect(query('help')?.getAttribute('title')).toBe('快捷键帮助（⌘/）')
        })
    })
})

describe('StatusBar：瞬时反馈段（宿主注入 + 包内单例补位）', () => {
    it('缺省隐藏，随 feedback 出现/消失', () => {
        const editor = makeEditor()
        const { rerender } = render(<StatusBar editor={editor} />)
        expect(query('feedback')).toBeNull()

        rerender(<StatusBar editor={editor} feedback="已保存 graph JSON（canvas.graph.json）" />)
        expect(query('feedback')?.textContent).toBe('已保存 graph JSON（canvas.graph.json）')

        rerender(<StatusBar editor={editor} feedback="" />)
        expect(query('feedback')).toBeNull()
    })

    it('宿主沉默时显示 useTransientFeedback 瞬时文案，清空即隐藏', async () => {
        const editor = makeEditor()
        renderBar(editor)
        expect(query('feedback')).toBeNull()

        act(() => {
            feedback().show('上传不可用：未接入上传实现，图片未添加')
        })
        expect(query('feedback')?.textContent).toBe('上传不可用：未接入上传实现，图片未添加')

        act(() => {
            feedback().clear()
        })
        expect(query('feedback')).toBeNull()
    })

    it('宿主注入文案优先（两路并存不互相覆盖），宿主清空后瞬时文案补位', () => {
        const editor = makeEditor()
        act(() => {
            feedback().show('包内瞬时')
        })
        const { rerender } = render(<StatusBar editor={editor} feedback="宿主动作读数" />)
        expect(query('feedback')?.textContent).toBe('宿主动作读数')

        rerender(<StatusBar editor={editor} feedback="" />)
        expect(query('feedback')?.textContent).toBe('包内瞬时')
    })
})
