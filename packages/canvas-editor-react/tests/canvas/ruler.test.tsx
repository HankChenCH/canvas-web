// @vitest-environment jsdom
/**
 * Ruler（react 移植，工票 20261201-fee5）——vue 包 ruler.mount.test.ts 的同域移植：
 * - 双条存在性：顶+左两条刻度条 + 角块，常显缺省，data-ruler-* 目验钩子与
 *   title/aria 无障碍属性；
 * - ⇧R 开关联动：开关态只读内核——executeShortcut('toggleRulers') 走 store ui
 *   分支通知，组件随显随隐；
 * - 刻度随缩放自适应：px 刻度密度按缩放换档（1-2-5 阶梯）、0 点=画布左上、
 *   刻度值随视口偏移联动；
 * - 拖出参考线手势起点：顶条 → 垂直参考线、左条 → 水平参考线（方向判定），场景
 *   坐标随 zoom/视口偏移换算，非左键不触发；落线（addGuide）归参考线层。
 *
 * jsdom 无 ResizeObserver/无布局：尺寸经 defineProperty 桩 clientWidth/
 * clientHeight 后手动触发 RO 回调；指针手势经 MouseEvent 按类型派发。
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { Ruler, type RulerGuideGesture } from '../../src/canvas/Ruler'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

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

/** ResizeObserver 桩：登记构造回调，测试手动触发（真机由浏览器在尺寸变化时回调） */
let fireResize: (() => void) | null = null
class ResizeObserverStub {
    constructor(callback: ResizeObserverCallback) {
        fireResize = () => act(() => callback([] as unknown as ResizeObserverEntry[], this as unknown as ResizeObserver))
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
if (typeof globalThis.ResizeObserver !== 'function') {
    ;(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub
}

if (typeof HTMLElement.prototype.setPointerCapture !== 'function') {
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { value: () => {}, configurable: true })
}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
    return editor
}

interface MountedRuler {
    root: HTMLElement
    gestures: Record<'start' | 'move' | 'end' | 'cancel', RulerGuideGesture[]>
    setBarSize: (width: number, height: number) => void
    bar: (hook: string) => HTMLElement
}

function mountRuler(editor: EditorSession): MountedRuler {
    const gestures = {
        start: [] as RulerGuideGesture[],
        move: [] as RulerGuideGesture[],
        end: [] as RulerGuideGesture[],
        cancel: [] as RulerGuideGesture[],
    }
    const handlers = {
        onGuideDragStart: (g: RulerGuideGesture) => gestures.start.push(g),
        onGuideDragMove: (g: RulerGuideGesture) => gestures.move.push(g),
        onGuideDragEnd: (g: RulerGuideGesture) => gestures.end.push(g),
        onGuideDragCancel: (g: RulerGuideGesture) => gestures.cancel.push(g),
    }
    const container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
        render(createElement(Ruler, { editor, ...handlers }), { container })
    })
    const root = container.querySelector<HTMLElement>('[data-ruler]')!
    return {
        root,
        gestures,
        bar: (hook: string) => container.querySelector<HTMLElement>(`[data-ruler-${hook}]`)!,
        setBarSize: (width: number, height: number): void => {
            const top = container.querySelector<HTMLElement>('[data-ruler-top]')!
            const left = container.querySelector<HTMLElement>('[data-ruler-left]')!
            Object.defineProperty(top, 'clientWidth', { configurable: true, value: width })
            Object.defineProperty(left, 'clientHeight', { configurable: true, value: height })
            fireResize?.()
        },
    }
}

/** 按指针事件类型派发（jsdom 无 PointerEvent：MouseEvent 按类型直发） */
function dispatchPointer(el: Element, type: string, init: MouseEventInit = {}): void {
    act(() => {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }))
    })
}

afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    fireResize = null
})

describe('Ruler：双条存在性（常显）', () => {
    it('缺省渲染：根 + 顶/左两条 + 角块，data-ruler-* 钩子齐备', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        expect(mounted.root.style.display).not.toBe('none')
        expect(mounted.bar('top')).not.toBeNull()
        expect(mounted.bar('left')).not.toBeNull()
        expect(mounted.bar('corner')).not.toBeNull()
    })

    it('两条 title + aria-label 齐备（水平/垂直语义可辨）', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        const top = mounted.bar('top')
        const left = mounted.bar('left')
        expect(top.getAttribute('title')).toBeTruthy()
        expect(top.getAttribute('aria-label')).toBeTruthy()
        expect(left.getAttribute('title')).toBeTruthy()
        expect(left.getAttribute('aria-label')).toBeTruthy()
        expect(top.getAttribute('aria-label')).not.toBe(left.getAttribute('aria-label'))
    })
})

describe('Ruler：⇧R 开关联动（读内核）', () => {
    it('executeShortcut(toggleRulers) 后隐藏，再切回显示', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        expect(mounted.root.style.display).not.toBe('none')

        // 宿主 useShortcuts 的分派面：⇧R → executeShortcut → 内核 ui 分支通知
        act(() => {
            editor.executeShortcut('toggleRulers')
        })
        expect(mounted.root.style.display).toBe('none')

        act(() => {
            editor.executeShortcut('toggleRulers')
        })
        expect(mounted.root.style.display).not.toBe('none')
    })
})

describe('Ruler：刻度随缩放自适应', () => {
    it('zoom 1、宽 500：0 点在条左缘，主刻度 50 一档带读数，副刻度更密', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        mounted.setBarSize(500, 400)

        const labels = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__label')]
        expect(labels.map((l) => l.textContent)).toEqual(
            ['0', '50', '100', '150', '200', '250', '300', '350', '400', '450', '500'],
        )
        // 0 点=画布左上：视口原点（场景 0）落在条左缘（left 0px）
        const zeroTick = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__tick')].find(
            (t) => t.textContent === '0',
        )
        expect((zeroTick as HTMLElement).style.left).toBe('0px')
        // 副刻度比主刻度密（一档主刻度间有多枚副刻度）
        const ticks = mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__tick')
        expect(ticks.length).toBeGreaterThan(labels.length)
    })

    it('放大（zoom 2）档距减半：副刻度 5px 场景一档、读数 25 一档', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        mounted.setBarSize(500, 400)
        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 2 })
        })

        const labelKeys = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__label')]
        // 可见场景范围 0..250，读数 0,25,…,250（密度随放大提高）
        expect(labelKeys[0]!.textContent).toBe('0')
        expect(labelKeys.map((l) => l.textContent)).toContain('25')
        expect(labelKeys.map((l) => l.textContent)).not.toContain('500')
    })

    it('缩小（zoom 0.1）档距放大：读数 500 一档，稀疏化', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        mounted.setBarSize(500, 400)
        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 0.1 })
        })

        const labelKeys = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__label')]
        expect(labelKeys[0]!.textContent).toBe('0')
        expect(labelKeys.map((l) => l.textContent)).toContain('500')
        expect(labelKeys.map((l) => l.textContent)).toContain('5000')
        expect(labelKeys.map((l) => l.textContent)).not.toContain('50')
    })

    it('0 点随视口偏移联动：viewport.x=100 后场景 100 落在条左缘', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        mounted.setBarSize(500, 400)
        act(() => {
            editor.store.setViewport({ x: 100, y: 0, zoom: 1 })
        })

        const labelKeys = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__label')]
        expect(labelKeys[0]!.textContent).toBe('100')
        const firstTick = [...mounted.root.querySelectorAll('[data-ruler-top] .cn-ruler__tick')].find(
            (t) => t.textContent === '100',
        )
        expect((firstTick as HTMLElement).style.left).toBe('0px')
        expect(labelKeys.map((l) => l.textContent)).not.toContain('0')
    })

    it('左条同理读 y 轴：viewport.y=50 后场景 50 在条顶缘', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        mounted.setBarSize(500, 400)
        act(() => {
            editor.store.setViewport({ x: 0, y: 50, zoom: 1 })
        })

        const labelKeys = [...mounted.root.querySelectorAll('[data-ruler-left] .cn-ruler__label')]
        expect(labelKeys[0]!.textContent).toBe('50')
        const firstTick = [...mounted.root.querySelectorAll('[data-ruler-left] .cn-ruler__tick')].find(
            (t) => t.textContent === '50',
        )
        expect((firstTick as HTMLElement).style.top).toBe('0px')
    })
})

describe('Ruler：拖出参考线手势起点', () => {
    it('顶条按下/移动/抬起：垂直方向手势，位置=场景 x', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        const bar = mounted.bar('top')

        dispatchPointer(bar, 'pointerdown', { clientX: 123, clientY: 5, button: 0 })
        dispatchPointer(bar, 'pointermove', { clientX: 150, clientY: 8, button: 0 })
        dispatchPointer(bar, 'pointerup', { clientX: 150, clientY: 8, button: 0 })

        expect(mounted.gestures.start).toEqual([{ orientation: 'vertical', position: 123 }])
        expect(mounted.gestures.move).toEqual([{ orientation: 'vertical', position: 150 }])
        expect(mounted.gestures.end).toEqual([{ orientation: 'vertical', position: 150 }])
    })

    it('左条：水平方向手势，位置=场景 y', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        const bar = mounted.bar('left')

        dispatchPointer(bar, 'pointerdown', { clientX: 5, clientY: 77, button: 0 })
        dispatchPointer(bar, 'pointerup', { clientX: 5, clientY: 77, button: 0 })

        expect(mounted.gestures.start).toEqual([{ orientation: 'horizontal', position: 77 }])
        expect(mounted.gestures.end).toEqual([{ orientation: 'horizontal', position: 77 }])
    })

    it('位置按 zoom/视口偏移换算场景坐标（zoom 2、x=100：屏 23 → 场景 111.5）', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        act(() => {
            editor.store.setViewport({ x: 100, y: 0, zoom: 2 })
        })

        dispatchPointer(mounted.bar('top'), 'pointerdown', { clientX: 23, clientY: 0, button: 0 })
        expect(mounted.gestures.start).toEqual([{ orientation: 'vertical', position: 111.5 }])
    })

    it('pointercancel 单发 onGuideDragCancel（不与抬手落线混淆，供参考线层丢弃中断手势）', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        const bar = mounted.bar('top')

        dispatchPointer(bar, 'pointerdown', { clientX: 30, clientY: 5, button: 0 })
        dispatchPointer(bar, 'pointercancel', { clientX: 40, clientY: 6 })

        expect(mounted.gestures.cancel).toEqual([{ orientation: 'vertical', position: 40 }])
        expect(mounted.gestures.end).toHaveLength(0)
        // 取消后手势已收束：后续移动不再发事件
        dispatchPointer(bar, 'pointermove', { clientX: 50, clientY: 6 })
        expect(mounted.gestures.move).toHaveLength(0)
    })

    it('非左键按下不触发手势', () => {
        const editor = makeEditor()
        const mounted = mountRuler(editor)
        const bar = mounted.bar('top')
        dispatchPointer(bar, 'pointerdown', { clientX: 10, clientY: 0, button: 2 })
        dispatchPointer(bar, 'pointermove', { clientX: 20, clientY: 0 })
        dispatchPointer(bar, 'pointerup', { clientX: 20, clientY: 0 })
        expect(mounted.gestures.start).toHaveLength(0)
        expect(mounted.gestures.move).toHaveLength(0)
        expect(mounted.gestures.end).toHaveLength(0)
    })
})
