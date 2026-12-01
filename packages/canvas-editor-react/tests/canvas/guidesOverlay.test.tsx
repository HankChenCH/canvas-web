// @vitest-environment jsdom
/**
 * GuidesOverlay（react 移植，工票 20261201-fee5）——vue 包 guidesOverlay.mount.test.ts
 * 的同域移植：
 * - 参考线呈现（读 listGuides）：空会话无参考线/吸附线/预览；addGuide 后贯穿细线
 *   （id/取向/位置钩子齐备，线体满幅贯穿挂载点）；位置随视口联动；removeGuide 消
 *   线、换文档清空；
 * - 拖出预览与落线（宿主转发 Ruler 四回调）：begin/move 呈预览、end 落线且预览
 *   消退；预览自身吸附（203 → 200）；cancel 丢弃中断手势；同轴防双线；孤立 end
 *   空转；
 * - 拖动再定位与拖回删除：随指针吸附跟随（自身轴排除防粘滞）、标尺条上删除、
 *   别处再定位、同轴合并、原位松手零通知、pointercancel 保留、非左键不抓取；
 * - 拖动吸附线（瞬时回显）：取向/位置/来源钩子、吸附修正落位置事务、endDrag 清
 *   空、与参考线视觉可区分。
 *
 * 标尺落点判定面桩：elementFromPoint 返回 data-ruler-* 元素（jsdom 不实现该方法）。
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement, createRef } from 'react'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import {
    GuidesOverlay,
    type GuidesOverlayHandle,
} from '../../src/canvas/GuidesOverlay'
import type { RulerGuideGesture } from '../../src/canvas/Ruler'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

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

if (typeof HTMLElement.prototype.setPointerCapture !== 'function') {
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { value: () => {}, configurable: true })
}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({
        width: 800,
        height: 600,
        background: null,
        layers: [textLayer({ position: { x: 200, y: 100 } }), textLayer({ position: { x: 500, y: 300 } })],
    })
    return editor
}

function mountOverlay(editor: EditorSession) {
    const handle = createRef<GuidesOverlayHandle>()
    const container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
        render(createElement(GuidesOverlay, { editor, ref: handle }), { container })
    })
    const root = container.querySelector('[data-guide-overlay]')!
    const line = (id: number | string) => container.querySelector(`[data-guide-line="${id}"]`) as HTMLElement | null
    return {
        container,
        root,
        handle: handle.current!,
        line,
        lines: () => container.querySelectorAll('[data-guide-line]'),
        snaps: () => container.querySelectorAll('[data-snap-line]'),
        preview: () => container.querySelector('[data-guide-preview]') as HTMLElement | null,
    }
}

/** 按指针事件类型派发（jsdom 无 PointerEvent：MouseEvent 按类型直发） */
function dispatchPointer(el: Element, type: string, init: MouseEventInit = {}): void {
    act(() => {
        el.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }))
    })
}

// ---- 标尺落点判定面桩：elementFromPoint 返回 data-ruler-* 元素 ----

type FromPoint = (x: number, y: number) => Element | null
const originalFromPoint = (document as { elementFromPoint?: FromPoint }).elementFromPoint
let rulerBar: HTMLDivElement | null = null

function ensureRulerBar(): HTMLDivElement {
    if (rulerBar === null) {
        rulerBar = document.createElement('div')
        rulerBar.setAttribute('data-ruler-top', '')
        document.body.appendChild(rulerBar)
    }
    return rulerBar
}

function stubElementFromPoint(el: Element | null): void {
    ;(document as { elementFromPoint: FromPoint }).elementFromPoint = () => el
}

afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    ;(document as { elementFromPoint?: FromPoint }).elementFromPoint = originalFromPoint
    rulerBar = null
})

describe('GuidesOverlay：参考线呈现（读 listGuides）', () => {
    it('空会话渲染根钩子，无参考线/吸附线/预览', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        expect(mounted.root).not.toBeNull()
        expect(mounted.lines()).toHaveLength(0)
        expect(mounted.snaps()).toHaveLength(0)
        expect(mounted.preview()).toBeNull()
    })

    it('addGuide 后呈现贯穿细线：id/取向/位置钩子齐备，线体满幅贯穿挂载点', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
            editor.addGuide({ orientation: 'horizontal', position: 300 })
        })

        const vertical = mounted.line(1)!
        expect(vertical.getAttribute('data-guide-orientation')).toBe('vertical')
        expect(vertical.getAttribute('data-guide-position')).toBe('205')
        expect(vertical.style.left).toBe('205px')
        // 满幅：自挂载点顶/左缘（标尺条底下）起，铺满可视窗口，不再按 doc 边界体裁
        expect(vertical.style.top).toBe('0px')
        expect(vertical.style.height).toBe('100%')

        const horizontal = mounted.line(2)!
        expect(horizontal.getAttribute('data-guide-orientation')).toBe('horizontal')
        expect(horizontal.getAttribute('data-guide-position')).toBe('300')
        expect(horizontal.style.top).toBe('300px')
        expect(horizontal.style.left).toBe('0px')
        expect(horizontal.style.width).toBe('100%')
    })

    it('位置随视口联动（平移/缩放同内容层换算）', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
            editor.addGuide({ orientation: 'horizontal', position: 300 })
        })

        act(() => {
            editor.store.setViewport({ x: 100, y: 50, zoom: 1 })
        })
        expect(mounted.line(1)!.style.left).toBe('105px')
        // 线体满幅自挂载点顶缘起：视口平移只动轴向定位，线体不随视口越出/伸缩
        expect(mounted.line(1)!.style.top).toBe('0px')
        expect(mounted.line(2)!.style.top).toBe('250px')

        act(() => {
            editor.store.setViewport({ x: 100, y: 50, zoom: 2 })
        })
        expect(mounted.line(1)!.style.left).toBe('210px')
    })

    it('removeGuide 后消线；换文档（openDocument）清空全部参考线', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        expect(mounted.line(1)).not.toBeNull()

        act(() => {
            editor.removeGuide(1)
        })
        expect(mounted.lines()).toHaveLength(0)

        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 300 })
        })
        expect(mounted.lines()).toHaveLength(1)
        act(() => {
            editor.openDocument({ width: 400, height: 300, background: null, layers: [textLayer()] })
        })
        expect(mounted.lines()).toHaveLength(0)
    })
})

describe('GuidesOverlay：拖出预览与落线（宿主转发 Ruler 四回调）', () => {
    it('begin/move 呈现预览线，end 落线（addGuide）且预览消退', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            mounted.handle.beginGuideDrag({ orientation: 'vertical', position: 123 })
        })
        expect(mounted.preview()).not.toBeNull()
        expect(mounted.preview()!.getAttribute('data-guide-orientation')).toBe('vertical')
        expect(mounted.preview()!.getAttribute('data-guide-position')).toBe('123')

        act(() => {
            mounted.handle.moveGuideDrag({ orientation: 'vertical', position: 130 })
        })
        expect(mounted.preview()!.getAttribute('data-guide-position')).toBe('130')

        act(() => {
            mounted.handle.endGuideDrag({ orientation: 'vertical', position: 130 })
        })
        expect(mounted.preview()).toBeNull()
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 130 }])
    })

    it('拖出预览自身吸附：近层盒缘预览即吸（203 → 200），落线落吸附位', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            mounted.handle.beginGuideDrag({ orientation: 'vertical', position: 203 })
        })
        expect(mounted.preview()!.getAttribute('data-guide-position')).toBe('200')

        act(() => {
            mounted.handle.endGuideDrag({ orientation: 'vertical', position: 203 })
        })
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 200 }])
    })

    it('guide-drag-cancel（系统中断）丢弃手势：不落线、预览消退', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            mounted.handle.beginGuideDrag({ orientation: 'horizontal', position: 77 })
        })
        expect(mounted.preview()).not.toBeNull()

        act(() => {
            mounted.handle.cancelGuideDrag()
        })
        expect(mounted.preview()).toBeNull()
        expect(editor.listGuides()).toEqual([])
    })

    it('落点恰在既有同向参考线轴上不重复落线（吸附贴合防双线）', () => {
        const editor = makeEditor()
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        const mounted = mountOverlay(editor)
        act(() => {
            mounted.handle.beginGuideDrag({ orientation: 'vertical', position: 205 })
            mounted.handle.endGuideDrag({ orientation: 'vertical', position: 205 })
        })
        expect(editor.listGuides().length).toBe(1)
    })

    it('孤立 end（未 begin）空转：不落线', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            mounted.handle.endGuideDrag({ orientation: 'vertical', position: 205 })
        })
        expect(editor.listGuides()).toEqual([])
    })
})

describe('GuidesOverlay：拖动再定位与拖回删除', () => {
    it('抓取拖动线随指针吸附跟随（再定位语义），落点在标尺条上删除（removeGuide）', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        let line = mounted.line(1)!

        stubElementFromPoint(ensureRulerBar())
        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 0 })
        // 203 在层盒缘 200 的吸附阈内：跟随呈吸附位（与拖出落线同一吸附数学）
        dispatchPointer(line, 'pointermove', { clientX: 203, clientY: 12 })
        line = mounted.line(1)!
        expect(line.getAttribute('data-guide-position')).toBe('200')
        expect(line.hasAttribute('data-guide-dragging')).toBe(true)
        expect(line.className).toContain('cn-guides__guide--will-delete')

        dispatchPointer(mounted.line(1)!, 'pointerup', { clientX: 203, clientY: 12 })
        expect(editor.listGuides()).toEqual([])
        expect(mounted.lines()).toHaveLength(0)
    })

    it('落在别处（非标尺）再定位：updateGuide 落位、内核列表同步、不删除', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        let line = mounted.line(1)!

        stubElementFromPoint(null)
        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 0 })
        // 230 出全部吸附阈（层缘 200 距 30、中轴 400 距 170）：呈原针位
        dispatchPointer(line, 'pointermove', { clientX: 230, clientY: 12 })
        line = mounted.line(1)!
        expect(line.hasAttribute('data-guide-dragging')).toBe(true)
        expect(line.getAttribute('data-guide-position')).toBe('230')
        expect(line.className).not.toContain('cn-guides__guide--will-delete')

        dispatchPointer(mounted.line(1)!, 'pointerup', { clientX: 230, clientY: 12 })
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 230 }])
        expect(mounted.line(1)!.getAttribute('data-guide-position')).toBe('230')
        expect(mounted.line(1)!.hasAttribute('data-guide-dragging')).toBe(false)
    })

    it('自身轴不供吸附（拖离原位不被拉回）：微移 208 停在 208', () => {
        const editor = makeEditor()
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        const mounted = mountOverlay(editor)
        let line = mounted.line(1)!

        stubElementFromPoint(null)
        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 0 })
        // 208 距层缘 200 已出阈（8 > 6）：若无自身轴排除会被原位 205 粘回
        dispatchPointer(line, 'pointermove', { clientX: 208, clientY: 12 })
        expect(mounted.line(1)!.getAttribute('data-guide-position')).toBe('208')

        dispatchPointer(mounted.line(1)!, 'pointerup', { clientX: 208, clientY: 12 })
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 208 }])
    })

    it('拖到既有同向参考线轴上松手合并（防同轴双线同门）：被拖线删除、留既有线', () => {
        const editor = makeEditor()
        act(() => {
            editor.addGuide({ orientation: 'horizontal', position: 310 })
            editor.addGuide({ orientation: 'horizontal', position: 420 })
        })
        const mounted = mountOverlay(editor)
        let line = mounted.line(1)!

        stubElementFromPoint(null)
        dispatchPointer(line, 'pointerdown', { clientX: 300, clientY: 310, button: 0 })
        // 423 在既有线 420 吸附阈内（水平向：画布中轴 300 距 123 已出阈）
        dispatchPointer(line, 'pointermove', { clientX: 302, clientY: 423 })
        expect(mounted.line(1)!.getAttribute('data-guide-position')).toBe('420')

        dispatchPointer(mounted.line(1)!, 'pointerup', { clientX: 302, clientY: 423 })
        expect(editor.listGuides()).toEqual([{ id: 2, orientation: 'horizontal', position: 420 }])
        expect(mounted.line(1)).toBeNull()
        expect(mounted.line(2)).not.toBeNull()
    })

    it('原位松手（点击不拖）同位空转：位置不动、不产生内核通知', () => {
        const editor = makeEditor()
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        const mounted = mountOverlay(editor)
        let line = mounted.line(1)!

        stubElementFromPoint(null)
        const changes: unknown[] = []
        editor.subscribe((change) => changes.push(change))
        // 205 距层缘 200 在吸附阈内：未拖动不得触发吸附再定位（落位取抓取途中
        // 最后吸附位，未动即内核位，松手不重复求位）
        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 0 })
        dispatchPointer(mounted.line(1)!, 'pointerup', { clientX: 205, clientY: 10 })
        expect(changes).toEqual([])
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 205 }])
        expect(mounted.line(1)!.hasAttribute('data-guide-dragging')).toBe(false)
    })

    it('pointercancel（系统接管指针）保留参考线', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        let line = mounted.line(1)!

        stubElementFromPoint(ensureRulerBar())
        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 0 })
        dispatchPointer(line, 'pointercancel', { clientX: 300, clientY: 12 })
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 205 }])
        expect(mounted.line(1)!.hasAttribute('data-guide-dragging')).toBe(false)
    })

    it('非左键按下不抓取', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
        })
        let line = mounted.line(1)!

        dispatchPointer(line, 'pointerdown', { clientX: 205, clientY: 10, button: 2 })
        dispatchPointer(line, 'pointermove', { clientX: 220, clientY: 12 })
        expect(mounted.line(1)!.hasAttribute('data-guide-dragging')).toBe(false)
        expect(editor.listGuides()).toEqual([{ id: 1, orientation: 'vertical', position: 205 }])
    })
})

describe('GuidesOverlay：拖动吸附线（瞬时回显）', () => {
    it('拖动会话命中轴呈现吸附线（取向/位置/来源钩子），吸附修正落位置事务', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)

        act(() => {
            editor.beginDrag(['layers', 1], 500, 300)
            editor.dragTo(206, 100)
        })

        // 内核吸附生效：拖动层盒吸到层 0 左缘/顶缘
        expect(editor.layerBoxAt(['layers', 1])!.x).toBe(200)
        const lines = [...mounted.snaps()]
        expect(lines.map((l) => l.getAttribute('data-snap-orientation'))).toEqual(['vertical', 'horizontal'])
        expect(lines.map((l) => l.getAttribute('data-snap-position'))).toEqual(['200', '100'])
        expect(lines.map((l) => l.getAttribute('data-snap-source'))).toEqual(['layer', 'layer'])

        act(() => {
            editor.endDrag()
        })
        expect(mounted.snaps()).toHaveLength(0)
    })

    it('已对齐（delta 0）也回显命中轴', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)

        act(() => {
            editor.beginDrag(['layers', 1], 500, 300)
            editor.dragTo(200, 100)
        })
        expect(mounted.snaps()).toHaveLength(2)
        act(() => {
            editor.endDrag()
        })
    })

    it('吸附线与参考线视觉可区分：类名互异，瞬时回显不驻留', () => {
        const editor = makeEditor()
        const mounted = mountOverlay(editor)
        act(() => {
            editor.addGuide({ orientation: 'vertical', position: 205 })
            editor.beginDrag(['layers', 1], 500, 300)
            editor.dragTo(206, 100)
        })

        const guide = mounted.line(1)!
        const snap = mounted.snaps()[0] as HTMLElement
        expect(guide.className).toContain('cn-guides__guide')
        expect(snap.className).toContain('cn-guides__snap')
        expect(guide.className).not.toBe(snap.className)
        act(() => {
            editor.endDrag()
        })
        // 参考线驻留、吸附线随会话结束消失（瞬时回显语义）
        expect(mounted.line(1)).not.toBeNull()
        expect(mounted.snaps()).toHaveLength(0)
    })
})
