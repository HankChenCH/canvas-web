// @vitest-environment jsdom
/**
 * 编辑滚动通道集成测试（spec 20261231-2f46 FR-4，seam 2 绑定层组件测试）：
 * - 编辑会话中，编辑浮层文本域（文本录入元素）上的滚轮让路原生滚动——画布
 *   wheel 桥不拦默认行为、不平移不缩放；录入目标判定走绑定层既有同口径函数
 *   （editableTarget.isTextEntryTarget）；
 * - 画布滚轮既有语义不变：canvas 上的 plain wheel 仍拦默认并平移（对照路）；
 * - 编辑浮层文本域由禁滚改为超内容可滚（overflow auto 内联声明，jsdom 不加载
 *   scoped 样式表，内联是本组件族的 DOM 可断言面）；
 * - 编辑浮层字号为图层设定值而非适配值（编辑浮层消费文档原图，长表达式层
 *   不吃画布显示收缩）。
 *
 * jsdom 无真实 2D context/ResizeObserver/matchMedia，按 CanvasSurface 契约补桩
 * （canvasSurface.mount.test 同门）。
 */
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'

import { EditorSession, type Canvas } from '@hankchen/canvas-editor'

import CanvasSurface from '../../src/canvas/CanvasSurface.vue'

// ---- jsdom 环境桩 ----

const dprListeners = new Set<() => void>()
if (typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: (_type: string, listener: () => void) => dprListeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => dprListeners.delete(listener),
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

const nullScheduler = () => () => {}

function mountSurface(layers: Canvas['layers']) {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    const hostEl = document.createElement('div')
    document.body.appendChild(hostEl)
    const wrapper = mount(CanvasSurface, { props: { editor }, attachTo: hostEl })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return {
        editor,
        wrapper,
        textarea: () => wrapper.find<HTMLElement>('textarea'),
        cleanup() {
            wrapper.unmount()
            hostEl.remove()
            editor.dispose()
        },
    }
}

const SOURCE = '证书 {{certName}} · 编号 {{certNo}}'
const LONG_SOURCE = `抬头 {{cert.title}} — ${'证书内容'.repeat(20)} — 尾注 {{cert.note}}`

function exprLayer(overrides: Record<string, unknown> = {}) {
    return {
        type: 'TextLayer' as const,
        name: '',
        visible: true,
        priority: 10,
        shape: {
            width: 100,
            height: 50,
            autoWidth: false,
            autoHeight: false,
            lineHeight: 1.2,
            padding: { top: 0, bottom: 0, left: 0, right: 0 },
            border: { top: null, bottom: null, left: null, right: null },
            backgroundColor: null,
        },
        align: { horizontal: 'left' as const, vertical: 'top' as const },
        position: { anchor: 'top-left' as const, x: 40, y: 30 },
        text: SOURCE,
        expression: SOURCE,
        font: '',
        fontSize: 16,
        fontColor: '#111827',
        angle: 0,
        autowrap: false,
        ...overrides,
    }
}

async function enterEditing(wrapper: ReturnType<typeof mount<typeof CanvasSurface>>, editor: EditorSession) {
    expect(editor.beginTextEdit(['layers', 0])).toBe(true)
    await nextTick()
    await nextTick()
    return wrapper.find<HTMLElement>('textarea')
}

describe('编辑滚动通道（FR-4）', () => {
    it('编辑浮层文本域上的滚轮让路原生滚动：不拦默认行为、画布视口不平移不缩放', async () => {
        const { editor, wrapper, cleanup } = mountSurface([exprLayer()])
        const el = await enterEditing(wrapper, editor)
        expect(el.exists()).toBe(true)
        const viewportBefore = { ...editor.store.ui.viewport }

        const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
        el.element.dispatchEvent(event)
        await nextTick()

        expect(event.defaultPrevented).toBe(false) // 原生滚动可用（不拦默认）
        expect(editor.store.ui.viewport).toEqual(viewportBefore) // 不平移不缩放
        cleanup()
    })

    it('画布滚轮既有语义不变：canvas 上的 plain wheel 仍拦默认并平移（对照路）', async () => {
        const { editor, wrapper, cleanup } = mountSurface([exprLayer()])
        const canvas = wrapper.find<HTMLElement>('.cn-surface__canvas:not(.cn-surface__canvas--overlay)')

        const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
        canvas.element.dispatchEvent(event)
        await nextTick()

        expect(event.defaultPrevented).toBe(true) // 拦浏览器默认（页面滚动）
        expect(editor.store.ui.viewport).toEqual({ x: 0, y: 120, zoom: 1 }) // 平移语义
        cleanup()
    })

    it('编辑浮层文本域超内容可滚：overflow 由禁滚（hidden）改为 auto', async () => {
        const { editor, wrapper, cleanup } = mountSurface([exprLayer()])
        const el = await enterEditing(wrapper, editor)

        expect(el.element.style.overflow).toBe('auto')
        cleanup()
    })

    it('编辑浮层字号为图层设定值而非适配值：长表达式层编辑中仍为设定 fontSize', async () => {
        const { editor, wrapper, cleanup } = mountSurface([exprLayer({ text: LONG_SOURCE, expression: LONG_SOURCE })])
        const el = await enterEditing(wrapper, editor)

        expect(el.element.style.fontSize).toBe('16px') // 设定值；显示收缩只在画布显示视图
        cleanup()
    })
})
