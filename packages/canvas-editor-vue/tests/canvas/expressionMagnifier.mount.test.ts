// @vitest-environment jsdom
/**
 * ExpressionMagnifier 组件集成测试（spec 20261231-2f46 FR-3，seam 2 绑定层组件测试）：
 * - 触发：悬停或选中表达式标记文本层 → 浮层出现，完整源文（含全部 `{{ }}` 片段
 *   原样、换行原样）以固定可读字号呈现；非表达式层/编辑会话进行中不出现；
 * - 钳位：placePopupInViewport 单点——贴视口边缘翻转/钳制，浮层不被裁切；
 * - 滚轮通道：浮层上的滚轮不冒泡到画布平移处理（Vue 原生 stop 原生语义）、
 *   不拦默认行为（原生滚动可用）。
 *
 * jsdom 无布局：浮层实测尺寸按原型 getter 桩（editOverlayToolbar.mount.test 同门），
 * 宿主视口 clientWidth/Height 按实例属性桩；期望值全部来自 spec 数字与手算几何。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import { EditorSession, type Canvas, type FrameScheduler } from '@hankchen/canvas-editor'

import ExpressionMagnifier from '../../src/canvas/ExpressionMagnifier.vue'
import { imageLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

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

/** 放大浮层实测尺寸桩（钳位断言的几何输入）：按根类名命中，其余元素照旧 0 */
const MAGNIFIER_SIZE = { width: 200, height: 100 }
for (const prop of ['offsetWidth', 'offsetHeight'] as const) {
    Object.defineProperty(HTMLElement.prototype, prop, {
        configurable: true,
        get(this: HTMLElement) {
            if (!this.classList.contains('cn-magnifier')) return 0
            return prop === 'offsetWidth' ? MAGNIFIER_SIZE.width : MAGNIFIER_SIZE.height
        },
    })
}

const nullScheduler: FrameScheduler = () => () => {}

/** 触发面经内核 ui 桥（订阅回调 → shallowRef → flush post watcher），排干两级刷新 */
async function settle(wrapper: ReturnType<typeof mount<typeof ExpressionMagnifier>>) {
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
}

const SOURCE = '证书 {{certName}} · 编号 {{certNo}}'

function makeEditor(layers: Canvas['layers']) {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return editor
}

function mountMagnifier(editor: EditorSession, hostSize = { width: 800, height: 600 }) {
    const hostEl = document.createElement('div')
    document.body.appendChild(hostEl)
    const wrapper = mount(ExpressionMagnifier, { props: { editor }, attachTo: hostEl })
    // 宿主视口（钳位的 viewport 输入）：真实装配里 = 画布表面盒 = 浮层根的
    // parentElement；jsdom 里 VTU 在 attachTo 内自建容器 div，桩落其上（组件
    // 重钳位时按 parentElement 现量读取）
    const hostBoxEl = wrapper.element.parentElement as HTMLElement
    Object.defineProperty(hostBoxEl, 'clientWidth', { value: hostSize.width, configurable: true })
    Object.defineProperty(hostBoxEl, 'clientHeight', { value: hostSize.height, configurable: true })
    return {
        wrapper,
        hostEl,
        popup: () => wrapper.find<HTMLElement>('[data-expression-magnifier]'),
        cleanup() {
            wrapper.unmount()
            hostEl.remove()
        },
    }
}

afterEach(() => {
    document.body.innerHTML = ''
})

describe('触发与呈现（FR-3）', () => {
    it('悬停表达式标记文本层：浮层出现，完整源文原样呈现（含全部 {{ }} 片段）且固定可读字号', async () => {
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)

        expect(popup().exists()).toBe(false) // 无悬停无浮层
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        expect(popup().exists()).toBe(true)
        expect(popup().text()).toBe(SOURCE)
        expect(popup().element.style.fontSize).toBe('13px') // 固定可读字号，不随图层设定值
        cleanup()
    })

    it('源文全量原样：换行与多片段逐字符保留（不读显示视图，不截断不删行）', async () => {
        const multiline = '抬头 {{a}}\n正文 {{b}} {{c}}'
        const editor = makeEditor([textLayer({ text: multiline, expression: multiline })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        expect(popup().text()).toBe(multiline)
        cleanup()
    })

    it('选中表达式标记文本层同样触发（无悬停）', async () => {
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setSelection(['layers', 0])
        await settle(wrapper)

        expect(popup().exists()).toBe(true)
        expect(popup().text()).toBe(SOURCE)
        cleanup()
    })

    it('悬停非表达式层不触发：静态文本层与图片层都无浮层', async () => {
        const editor = makeEditor([textLayer({ text: '静态文本' }), imageLayer()])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)

        editor.setHovered(['layers', 0])
        await settle(wrapper)
        expect(popup().exists()).toBe(false)

        editor.setHovered(['layers', 1])
        await settle(wrapper)
        expect(popup().exists()).toBe(false)

        editor.setHovered(null)
        editor.setSelection(['layers', 0]) // 选中静态层同样不触发
        await settle(wrapper)
        expect(popup().exists()).toBe(false)
        cleanup()
    })

    it('编辑会话进行中不出现（与编辑浮层互斥）：进入编辑后悬停/选中均无浮层', async () => {
        const editor = makeEditor([
            textLayer({ text: SOURCE, expression: SOURCE }),
            textLayer({ text: '静态' }),
        ])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)

        // 先悬停另一层建立浮层前置态，再进入表达式层编辑
        expect(editor.beginTextEdit(['layers', 0])).toBe(true)
        editor.setHovered(['layers', 1])
        await settle(wrapper)
        expect(popup().exists()).toBe(false)

        editor.setHovered(['layers', 0])
        await settle(wrapper)
        expect(popup().exists()).toBe(false) // 编辑中悬停表达式层也不出现
        cleanup()
    })

    it('悬停优先于选中：悬停非表达式层时不出现，即使选中层是表达式层', async () => {
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE }), textLayer({ text: '静态' })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setSelection(['layers', 0])
        await settle(wrapper)
        expect(popup().exists()).toBe(true)

        editor.setHovered(['layers', 1]) // 指针当下的目标是静态层
        await settle(wrapper)
        expect(popup().exists()).toBe(false)

        editor.setHovered(null) // 指针离开：回落到选中的表达式层
        await settle(wrapper)
        expect(popup().exists()).toBe(true)
        cleanup()
    })
})

describe('视口钳位（贴边不裁，placePopupInViewport 单点）', () => {
    it('图层贴画布下缘：下方放不下向上翻转，浮层完整可见', async () => {
        // 盒 (300,550,100,40)：下缘 590 + 间隙 4 + 浮层高 100 = 694 > 600−4（放不下）
        // 翻转：550 − 4 − 100 = 446 ≥ margin 4
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE, position: { anchor: 'top-left', x: 300, y: 550 } })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        expect(popup().element.style.top).toBe('446px')
        expect(popup().element.style.left).toBe('300px')
        cleanup()
    })

    it('翻转也不足时钳制视口内：下缘贴 viewport − margin 不裁切', async () => {
        // 盒 (100,100,80,400)：下缘 500 → 下方 604 > 596 放不下；翻转 100 − 104 = −4 < 4
        // → 钳制 top = min(504, 600 − 4 − 100) = 496
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE, position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 80, height: 400, autoWidth: false, autoHeight: false, lineHeight: 1.2, padding: { top: 0, bottom: 0, left: 0, right: 0 }, border: { top: null, bottom: null, left: null, right: null }, backgroundColor: null } })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        expect(popup().element.style.top).toBe('496px')
        cleanup()
    })

    it('横向右缘收口：浮层不越视口右缘', async () => {
        // 盒 x=700：left 700 > 800 − 4 − 200 = 596 → 收口 596
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE, position: { anchor: 'top-left', x: 700, y: 100 } })])
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        expect(popup().element.style.left).toBe('596px')
        cleanup()
    })

    it('相机动跟随：平移后锚点按新视口折算重钳位', async () => {
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE })]) // 盒 (0,0,100,50)
        const { wrapper, popup, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        editor.panBy(-10, -20) // cam (10,20)：盒屏幕位 (−10,−20)，下缘 30 → 下方放得下
        await settle(wrapper)
        expect(popup().element.style.top).toBe('34px') // 30 + 间隙 4
        expect(popup().element.style.left).toBe('4px') // 锚出视口左缘：钳到 margin 内不裁
        cleanup()
    })
})

describe('浮层滚轮通道（不冒泡到画布平移处理）', () => {
    it('浮层上的滚轮：不冒泡到宿主（Vue 原生 stop）、不拦默认行为（原生滚动可用）', async () => {
        const editor = makeEditor([textLayer({ text: SOURCE, expression: SOURCE })])
        const { wrapper, popup, hostEl, cleanup } = mountMagnifier(editor)
        editor.setHovered(['layers', 0])
        await settle(wrapper)

        let hostReceived = 0
        hostEl.addEventListener('wheel', () => {
            hostReceived += 1
        })
        const event = new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
        popup().element.dispatchEvent(event)
        await settle(wrapper)

        expect(hostReceived).toBe(0) // 不冒泡：画布平移处理收不到
        expect(event.defaultPrevented).toBe(false) // 不拦默认：原生滚动可用
        cleanup()
    })
})
