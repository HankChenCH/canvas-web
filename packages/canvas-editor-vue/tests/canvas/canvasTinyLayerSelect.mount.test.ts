// @vitest-environment jsdom
/**
 * 极小图层选中挂载测试（seam 3，工单 20261231-b162）：CanvasSurface 挂载 +
 * gizmo 覆盖层画笔消费内核聚合柄集——绑定侧零柄逻辑，绘制面完全由内核柄集驱动：
 * - 选中盒屏幕尺寸低于柄聚合阈值 16px（100×50 盒 @ zoom 0.125 = 12.5×6.25）：
 *   完整选中框照画 + 仅右下单柄（八柄不再糊住小盒）；
 * - 放大跨过阈值（zoom 1 = 100×50）：同一画笔恢复八柄（跨阈值双向由同一内核
 *   判定驱动，绑定无第二次实现）。
 *
 * jsdom 无真实 2D context/ResizeObserver/matchMedia，按组件契约补最小桩；重绘
 * 驱动用手动帧调度器，笔画经录制 ctx 断言（gizmo.test.ts 同款替身）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import CanvasSurface from '../../src/canvas/CanvasSurface.vue'
import { createGizmoOverlayPainter } from '../../src/canvas/gizmo'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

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

// ---- 录制设施 ----

/** 手动帧调度器：捕获回调，测试里手动 flush（模拟 rAF 时机） */
function manualScheduler(): FrameScheduler & { flush: () => void } {
    let queued: (() => void) | null = null
    return Object.assign(
        (cb: () => void) => {
            queued = cb
            return () => {
                queued = null
            }
        },
        {
            flush() {
                const cb = queued
                queued = null
                cb?.()
            },
        },
    )
}

/** 纯对象 ctx 替身：记录关键笔画调用与线宽（jsdom 无 canvas） */
function mockCtx() {
    const calls: string[] = []
    const lineWidths: number[] = []
    const fills: string[] = []
    return {
        calls,
        lineWidths,
        fills,
        canvas: { width: 600, height: 400 },
        setTransform(...args: number[]) {
            calls.push(`transform:${args.join(',')}`)
        },
        clearRect(...args: number[]) {
            calls.push(`clear:${args.join(',')}`)
        },
        strokeRect(...args: number[]) {
            calls.push(`stroke:${args.join(',')}`)
        },
        fillRect(...args: number[]) {
            fills.push(`fill:${args.join(',')}`)
            calls.push(`fill:${args.join(',')}`)
        },
        set lineWidth(v: number) {
            lineWidths.push(v)
        },
    } as unknown as CanvasRenderingContext2D & { calls: string[]; lineWidths: number[]; fills: string[] }
}

const strokes = (ctx: { calls: string[] }) => ctx.calls.filter((c) => c.startsWith('stroke'))

/** 被选小盒：文档 100×50 @ (100,200)，zoom 0.125 时屏幕 12.5×6.25 < 16px 阈值 */
const tinyLayerDoc = () => ({
    width: 2400,
    height: 1500,
    background: null,
    layers: [textLayer({ position: { anchor: 'top-left', x: 100, y: 200 }, shape: { width: 100, height: 50 } })],
})

function mountSurface(ctx: CanvasRenderingContext2D) {
    const scheduler = manualScheduler()
    const editor = new EditorSession({ scheduleFrame: scheduler })
    const hostEl = document.createElement('div')
    document.body.appendChild(hostEl)
    const wrapper = mount(CanvasSurface, { props: { editor }, attachTo: hostEl })

    editor.setOverlayPainter(createGizmoOverlayPainter(editor, ctx))
    editor.openDocument(tinyLayerDoc())
    scheduler.flush() // 挂载期 setSurfaceSize 触发的首帧

    return {
        editor,
        scheduler,
        cleanup() {
            wrapper.unmount()
            hostEl.remove()
            editor.dispose()
        },
    }
}

afterEach(() => {
    for (const listener of [...dprListeners]) dprListeners.delete(listener)
})

describe('极小图层选中：gizmo 消费内核聚合柄集（seam 3 挂载面）', () => {
    it('选中盒屏幕尺寸低于 16px 阈值：完整选中框 + 仅右下单柄', () => {
        const ctx = mockCtx()
        const { editor, scheduler, cleanup } = mountSurface(ctx)
        editor.store.setViewport({ x: 0, y: 0, zoom: 0.125 })
        editor.setSelection(['layers', 0])
        scheduler.flush()

        // 选中框照画（完整可辨）；柄集 = 内核聚合判定产物：仅 se 一柄，
        // 柄边长 8css/0.125 = 64 场景单位，中心 (200,250)
        expect(strokes(ctx)).toEqual(['stroke:100,200,100,50', 'stroke:168,218,64,64'])
        expect(ctx.fills).toEqual(['fill:168,218,64,64'])
        expect(ctx.lineWidths).toEqual([16, 16]) // 框与柄线宽 2css/0.125
        cleanup()
    })

    it('放大跨过阈值恢复八柄（同一判定双向驱动）', () => {
        const ctx = mockCtx()
        const { editor, scheduler, cleanup } = mountSurface(ctx)
        editor.store.setViewport({ x: 0, y: 0, zoom: 0.125 })
        editor.setSelection(['layers', 0])
        scheduler.flush()
        ctx.calls.length = 0
        ctx.fills.length = 0
        ctx.lineWidths.length = 0

        editor.store.setViewport({ x: 0, y: 0, zoom: 1 })
        scheduler.flush()

        // zoom 1：屏幕 100×50 ≥ 阈值 → 八柄全回（柄边长 8 场景单位）
        expect(strokes(ctx)).toEqual([
            'stroke:100,200,100,50',
            'stroke:96,196,8,8', // nw
            'stroke:146,196,8,8', // n
            'stroke:196,196,8,8', // ne
            'stroke:196,221,8,8', // e
            'stroke:196,246,8,8', // se
            'stroke:146,246,8,8', // s
            'stroke:96,246,8,8', // sw
            'stroke:96,221,8,8', // w
        ])
        expect(ctx.lineWidths).toEqual([2, 2])
        cleanup()
    })
})
