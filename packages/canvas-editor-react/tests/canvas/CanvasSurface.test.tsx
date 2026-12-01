// @vitest-environment jsdom
/**
 * CanvasSurface（react 首批）mount 测试——vue 包 canvasSurface.mount.test.ts +
 * canvasDrop.mount.test.ts 的同域移植（浮层组归工票 fee5，其用例随后续票补齐）：
 * - contextlost preventDefault 声明可恢复；contextrestored 强制全量重绘（内容层
 *   begin 恰一次 + 覆盖层画笔被调），两层各自挂监听；
 * - dpr 变更：媒体查询自再注册 → setDevicePixelRatio 传导进会话（覆盖层收到新
 *   dpr）、背靠背同步排空挂起帧（清屏后无空白窗口期）；
 * - 指针手势桥：Alt+拖复制、普通拖动、八柄缩放（柄面优先）、画拉建层（武装态
 *   手势/Esc 守卫/Shift 传缝/crosshair 光标）、橡皮筋画笔组合；
 * - 拖文件入画布：mime 过滤、canUpload=false 静默忽略 + 状态栏瞬时反馈。
 *
 * jsdom 无真实 2D context/ResizeObserver/matchMedia/PointerEvent，按组件契约补
 * 最小桩：重绘驱动用手动帧调度器，呈现结果经录制后端与覆盖层画笔读数断言。
 */
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'

import { EditorSession, type FrameScheduler, type OverlayPainter } from '@hankchen/canvas-editor'

import { CanvasSurface, type CanvasSurfaceReady } from '../../src/canvas/CanvasSurface'
import { drawCreateRubberBand } from '../../src/canvas/createBand'
import { useTransientFeedback } from '../../src/shared/useTransientFeedback'
import { cellLayer, imageLayer, rowLayer, tableLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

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

/** jsdom 无 pointer capture（拖动手势抓取依赖）：补不抛错的空实现（抓取语义无断言面） */
if (typeof HTMLElement.prototype.setPointerCapture !== 'function') {
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { value: () => false, configurable: true })
}

function setDevicePixelRatio(value: number): void {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value })
}
function fireDprChange(): void {
    for (const listener of [...dprListeners]) listener()
}

// ---- 录制设施 ----

/** 录制后端：数 begin（每次内容重绘恰一次），其余原语空实现 */
function recordingBackend() {
    let begins = 0
    return {
        begin() {
            begins += 1
        },
        end() {},
        drawRect() {},
        drawImage() {},
        drawText() {},
        beginCount: () => begins,
        reset: () => {
            begins = 0
        },
    }
}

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

const emptyDoc = { width: 400, height: 300, background: null, layers: [] }

interface MountedSurface {
    editor: EditorSession
    backend: ReturnType<typeof recordingBackend>
    scheduler: ReturnType<typeof manualScheduler>
    overlayDprs: number[]
    contentCanvas: HTMLCanvasElement
    overlayCanvas: HTMLCanvasElement
    host: HTMLElement
}

function mountSurface(painterFactory?: (editor: EditorSession) => OverlayPainter): MountedSurface {
    const scheduler = manualScheduler()
    const editor = new EditorSession({ scheduleFrame: scheduler })
    const backend = recordingBackend()
    const overlayDprs: number[] = []
    const overlayPainter: OverlayPainter = painterFactory
        ? painterFactory(editor)
        : (args) => overlayDprs.push(args.dpr)

    let ready: CanvasSurfaceReady | null = null
    const { container } = render(
        createElement(CanvasSurface, {
            editor,
            onReady: (surface: CanvasSurfaceReady) => {
                ready = surface
            },
        }),
    )

    editor.attachContentBackend(backend)
    editor.setOverlayPainter(overlayPainter)
    editor.openDocument(emptyDoc)
    scheduler.flush() // 挂载期 setSurfaceSize 触发的首帧
    backend.reset()
    overlayDprs.length = 0

    const canvases = container.querySelectorAll('canvas')
    expect(ready).not.toBeNull()
    return {
        editor,
        backend,
        scheduler,
        overlayDprs,
        contentCanvas: canvases[0]!,
        overlayCanvas: canvases[1]!,
        host: container.querySelector('.cn-surface')!,
    }
}

afterEach(() => {
    cleanup()
    setDevicePixelRatio(1)
    fireDprChange()
})

/** 指针/拖放手势经 act 包裹：手势桥的 setState 必须在 React 事务内落地 */
const dispatchPointer = (host: HTMLElement, type: string, init: MouseEventInit = {}): boolean => {
    let prevented = false
    act(() => {
        prevented = !host.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
    })
    return prevented
}
const dispatchKey = (key: string, init: KeyboardEventInit = {}): void => {
    act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }))
    })
}

describe('contextlost / contextrestored', () => {
    it('contextlost：preventDefault 声明可恢复（MDN：不拦 = 永久丢失）', () => {
        const { contentCanvas, overlayCanvas } = mountSurface()

        for (const canvas of [contentCanvas, overlayCanvas]) {
            const lost = new Event('contextlost', { cancelable: true })
            canvas.dispatchEvent(lost)
            expect(lost.defaultPrevented).toBe(true)
        }
    })

    it('contextrestored：恢复后强制全量重绘——合帧后内容层 begin 恰一次、覆盖层画笔被调；两层各自挂监听', () => {
        const { contentCanvas, overlayCanvas, backend, scheduler, overlayDprs } = mountSurface()

        contentCanvas.dispatchEvent(new Event('contextlost')) // lost 本身不触发重绘
        overlayCanvas.dispatchEvent(new Event('contextlost'))
        expect(backend.beginCount()).toBe(0)
        expect(overlayDprs).toHaveLength(0)

        // 两层的 restored 各自强制重绘；同一帧内合帧为一次全量重绘
        contentCanvas.dispatchEvent(new Event('contextrestored'))
        overlayCanvas.dispatchEvent(new Event('contextrestored'))
        scheduler.flush()

        expect(backend.beginCount()).toBe(1)
        expect(overlayDprs).toHaveLength(1)
    })
})

describe('DPR/屏幕变更即时适配', () => {
    it('dpr 变更：setDevicePixelRatio 传导进会话，覆盖层收到新 dpr（画布坐标语义不变）', () => {
        const { scheduler, backend, overlayDprs } = mountSurface()

        setDevicePixelRatio(2)
        fireDprChange()
        scheduler.flush()

        expect(overlayDprs).toEqual([2])
        expect(backend.beginCount()).toBe(1) // 双层都重绘：内容层 begin 恰一次
    })

    it('媒体查询自再注册：dpr 1→2→3 连续变更每次都跟进（旧查询失配后换新查询监听）', () => {
        const { scheduler, overlayDprs } = mountSurface()

        setDevicePixelRatio(2)
        fireDprChange()
        scheduler.flush()
        setDevicePixelRatio(3)
        fireDprChange()
        scheduler.flush()

        expect(overlayDprs).toEqual([2, 3])
    })

    it('dpr 变更背靠背补绘：每次变更同步排空挂起帧，清屏后无空白窗口期', () => {
        const { overlayDprs } = mountSurface()

        setDevicePixelRatio(2)
        fireDprChange()
        expect(overlayDprs).toEqual([2])
        setDevicePixelRatio(3)
        fireDprChange()
        expect(overlayDprs).toEqual([2, 3])
    })
})

describe('指针手势桥：点选/拖动/八柄缩放', () => {
    it('Alt+拖快速复制：altKey 起点一次性判定，首移越阈副本落地并自动选中', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 50, clientY: 25, altKey: true })
        expect(editor.store.ui.drag?.copy).toBe(true)
        expect(editor.store.ui.drag?.copyPending).toBe(true)
        expect(editor.store.ui.selection).toEqual(['layers', 0])

        // 中途松 Alt（move 事件 altKey=false）：修饰键起点一次性判定——副本照常落下
        dispatchPointer(host, 'pointermove', { clientX: 60, clientY: 35, altKey: false })
        expect(editor.store.doc!.layers).toHaveLength(2)
        expect(editor.store.ui.selection).toEqual(['layers', 1]) // 副本自动选中

        dispatchPointer(host, 'pointerup', { clientX: 60, clientY: 35 })
        expect(editor.store.ui.drag).toBeNull()
    })

    it('未按 Alt 走普通拖动：无 copy 标记、首移移动源层不插副本', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 50, clientY: 25 })
        expect(editor.store.ui.drag?.copy).toBeFalsy()

        dispatchPointer(host, 'pointermove', { clientX: 60, clientY: 35 })
        expect(editor.store.doc!.layers).toHaveLength(1)
        expect(editor.store.doc!.layers[0]!.position).toMatchObject({ x: 10, y: 10 }) // 源自己位移

        dispatchPointer(host, 'pointerup', { clientX: 60, clientY: 35 })
    })

    it('点 se 柄开缩放会话：位移写回宽高，抬手闭合且一步历史（柄面优先于图层命中）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        editor.setSelection(['layers', 0])

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 50 })
        expect(editor.store.ui.resize?.handle).toBe('se')
        expect(editor.store.ui.drag).toBeNull() // 不进拖动

        dispatchPointer(host, 'pointermove', { clientX: 130, clientY: 80 })
        expect(editor.store.doc!.layers[0]!.shape).toMatchObject({ width: 130, height: 80 })

        dispatchPointer(host, 'pointerup', { clientX: 130, clientY: 80 })
        expect(editor.store.ui.resize).toBeNull()
        expect(editor.store.history).toHaveLength(1) // 一次手势 = 一步历史
    })

    it('柄下叠着别的层：点柄缩放不改选（柄面优先），松手保持原选中', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({
            width: 800,
            height: 600,
            background: null,
            layers: [
                textLayer({ priority: 10 }),
                textLayer({ priority: 20, position: { anchor: 'top-left', x: 90, y: 40 } }),
            ],
        })
        editor.setSelection(['layers', 0])

        // se 柄 (100,50) 落在 layer1（视觉更上）内：柄面优先 → 仍缩放 layer0
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 50 })
        expect(editor.store.ui.resize?.path).toEqual(['layers', 0])
        expect(editor.store.ui.selection).toEqual(['layers', 0])
        dispatchPointer(host, 'pointerup', { clientX: 100, clientY: 50 })
    })

    it('行层（宽强同步）只有 n/s 柄：点原 se 柄位置不开缩放、照常改选', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({
            width: 800,
            height: 600,
            background: null,
            layers: [tableLayer([rowLayer([cellLayer(textLayer())])])],
        })
        editor.setSelection(['layers', 0, 'rows', 0])
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 50 })
        expect(editor.store.ui.resize).toBeNull()
        dispatchPointer(host, 'pointerup', { clientX: 100, clientY: 50 })
    })
})

describe('画拉建层接线：武装态手势 + Esc 守卫 + 橡皮筋呈现', () => {
    it('武装态左键按下开画拉：不平移、不改选、不开拖动/缩放会话；move 求位、up 落库选中解除武装', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        editor.setSelection(['layers', 0])
        act(() => {
            editor.armLayerCreate('TableLayer')
        })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 300, clientY: 200 })
        // 优先开画拉：压过空白平移（视口不动）、图层命中/柄面（选中不变、无 drag/resize 会话）
        expect(editor.store.ui.create?.startScene).toEqual({ x: 300, y: 200 })
        expect(editor.store.ui.drag).toBeNull()
        expect(editor.store.ui.resize).toBeNull()
        expect(editor.store.ui.selection).toEqual(['layers', 0])
        expect(editor.store.ui.viewport).toEqual({ x: 0, y: 0, zoom: 1 })

        dispatchPointer(host, 'pointermove', { clientX: 360, clientY: 240 })
        expect(editor.store.ui.create?.rect).toEqual({ x: 300, y: 200, width: 60, height: 40 })

        dispatchPointer(host, 'pointerup', { clientX: 360, clientY: 240 })
        expect(editor.store.doc!.layers).toHaveLength(2) // 落库
        expect(editor.store.ui.selection).toEqual(['layers', 1]) // 自动选中新层
        expect(editor.store.ui.armedCreate).toBeNull() // 解除武装
        expect(editor.store.ui.create).toBeNull()
        expect(editor.store.history).toHaveLength(1) // 一次手势 = 一步历史
    })

    it('非武装态行为回归不变：空白按下拖拽仍平移、不建层', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 300, clientY: 200 })
        expect(editor.store.ui.create).toBeNull()
        dispatchPointer(host, 'pointermove', { clientX: 320, clientY: 210 })
        expect(editor.store.ui.viewport).toEqual({ x: -20, y: -10, zoom: 1 }) // 空白平移
        dispatchPointer(host, 'pointerup', { clientX: 320, clientY: 210 })
        expect(editor.store.doc!.layers).toHaveLength(1)
    })

    it('武装态空格+左键 / 中键平移不受影响（wantPan 先于武装分派）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
        act(() => {
            editor.armLayerCreate('TableLayer')
        })

        // 中键平移
        dispatchPointer(host, 'pointerdown', { button: 1, clientX: 300, clientY: 200 })
        dispatchPointer(host, 'pointermove', { clientX: 310, clientY: 210 })
        expect(editor.store.ui.create).toBeNull()
        expect(editor.store.ui.viewport).toEqual({ x: -10, y: -10, zoom: 1 })
        dispatchPointer(host, 'pointerup', { clientX: 310, clientY: 210 })

        // 空格 + 左键平移（空格按住跟踪在窗口级；key 值 = 空格字符、code = 物理键码）
        dispatchKey(' ', { code: 'Space' })
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 300, clientY: 200 })
        dispatchPointer(host, 'pointermove', { clientX: 320, clientY: 200 })
        expect(editor.store.ui.create).toBeNull()
        expect(editor.store.ui.viewport).toEqual({ x: -30, y: -10, zoom: 1 }) // 纯横向拖：y 不变
        dispatchPointer(host, 'pointerup', { clientX: 320, clientY: 200 })
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))
        })
    })

    it('Esc 解除武装（待命态）：零副作用，不走 escapeSelection 选择升级链', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        editor.setSelection(['layers', 0]) // 根层选中：escapeSelection 会清空选择
        act(() => {
            editor.armLayerCreate('TableLayer')
        })

        dispatchKey('Escape')
        expect(editor.store.ui.armedCreate).toBeNull()
        expect(editor.store.ui.selection).toEqual(['layers', 0]) // 选择升级链未走
        expect(editor.store.doc!.layers).toHaveLength(1)
        expect(editor.store.history).toHaveLength(0)
    })

    it('Esc 取消画拉（画拉态）：会话清除零文档写入，随后的抬手空转', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
        act(() => {
            editor.armLayerCreate('TextLayer')
        })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 100 })
        dispatchPointer(host, 'pointermove', { clientX: 200, clientY: 160 })
        dispatchKey('Escape')
        expect(editor.store.ui.create).toBeNull()
        expect(editor.store.ui.armedCreate).toBeNull()
        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(editor.store.history).toHaveLength(0)

        dispatchPointer(host, 'pointerup', { clientX: 200, clientY: 160 }) // 会话已清：空转
        expect(editor.store.doc!.layers).toHaveLength(0)
    })

    it('非武装态 Esc 走选择升级链（清空选中）——浮层关闭归 fee5 后续接线', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        editor.setSelection(['layers', 0])

        dispatchKey('Escape')
        expect(editor.store.ui.selection).toBeNull()
    })

    it('武装态 crosshair 光标：待命即现、画拉中保持、落库解除随武装清空', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })

        act(() => {
            editor.armLayerCreate('TextLayer')
        })
        expect(host.style.cursor).toBe('crosshair') // 武装待命

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 100 })
        dispatchPointer(host, 'pointermove', { clientX: 200, clientY: 160 })
        expect(host.style.cursor).toBe('crosshair') // 画拉中一次定死

        dispatchPointer(host, 'pointerup', { clientX: 200, clientY: 160 })
        expect(host.style.cursor).toBe('') // 建层解除武装，光标还原
    })

    it('画拉：Shift 瞬时反转建层比例槽态（槽自由 + Shift = 临时钳 1:1），松开还原', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
        act(() => {
            editor.armLayerCreate('ImageLayer')
        })

        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 300, clientY: 200 })
        dispatchPointer(host, 'pointermove', { clientX: 360, clientY: 240, shiftKey: true })
        expect(editor.store.ui.create?.rect).toEqual({ x: 300, y: 200, width: 60, height: 60 }) // 1:1 钳

        dispatchPointer(host, 'pointermove', { clientX: 360, clientY: 240 }) // 松开：还原自由
        expect(editor.store.ui.create?.rect).toEqual({ x: 300, y: 200, width: 60, height: 40 })

        dispatchPointer(host, 'pointerup', { clientX: 360, clientY: 240 })
        expect(editor.store.doc!.layers[0]!.shape).toMatchObject({ width: 60, height: 40 }) // 末态自由
    })

    it('橡皮筋呈现（gizmo 同缝组合画笔）：虚线矩形 + W×H 气泡随会话，落库即撤', () => {
        const strokes: string[] = []
        const texts: string[] = []
        const bandCtx = {
            canvas: { width: 800, height: 600 },
            setTransform() {},
            clearRect() {},
            setLineDash() {},
            fillRect() {},
            strokeRect(...args: number[]) {
                strokes.push(`stroke:${args.join(',')}`)
            },
            beginPath() {},
            roundRect() {},
            fill() {},
            fillText(text: string) {
                texts.push(text)
            },
            measureText() {
                return { width: 40 }
            },
        }
        const mounted = mountSurface((editor) => (args) =>
            drawCreateRubberBand(bandCtx as unknown as CanvasRenderingContext2D, editor, args),
        )
        const { editor, host, scheduler } = mounted
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
        act(() => {
            editor.armLayerCreate('TextLayer')
        })

        // 按下即建会话但零尺寸不画；合帧语义下 move 后的 flush 画的是最新 rect
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 100 })
        dispatchPointer(host, 'pointermove', { clientX: 180, clientY: 140 })
        scheduler.flush()
        expect(strokes).toEqual(['stroke:100,100,80,40'])
        expect(texts).toEqual(['80 × 40'])

        dispatchPointer(host, 'pointerup', { clientX: 180, clientY: 140 })
        scheduler.flush()
        expect(texts).toEqual(['80 × 40']) // 会话清空：不再画
        expect(strokes).toHaveLength(1) // 落库帧只有清屏（无新笔画）
    })
})

describe('拖文件入画布：mime 过滤与降级反馈', () => {
    /** 瞬时反馈单例经 renderHook 持有（hook 不能在组件树外调用）；先清态免跨测试串扰 */
    const mountFeedback = () => {
        const feedback = renderHook(() => useTransientFeedback())
        act(() => {
            feedback.result.current.clear()
        })
        return feedback
    }

    /** jsdom 无 DragEvent：普通 Event + dataTransfer 手工桩 */
    const dragEvent = (type: 'dragover' | 'drop', files: readonly File[], x = 0, y = 0): DragEvent => {
        const event = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
        Object.defineProperty(event, 'clientX', { value: x })
        Object.defineProperty(event, 'clientY', { value: y })
        Object.defineProperty(event, 'dataTransfer', {
            value: {
                dropEffect: 'none',
                items: files.map((f) => ({ kind: 'file', type: f.type })),
                files: [...files],
            },
        })
        return event
    }

    it('非图片拖放静默忽略（不接管 dragover，不建层不反馈）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        const feedback = mountFeedback()
        const txt = new File([new Uint8Array([4])], 'notes.txt', { type: 'text/plain' })

        host.dispatchEvent(dragEvent('dragover', [txt]))
        expect(host.querySelector('[data-drop-hint]')).toBeNull() // 未声明可放置

        act(() => {
            host.dispatchEvent(dragEvent('drop', [txt]))
        })
        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(feedback.result.current.message).toBe('')
    })

    it('canUpload=false：drop 静默忽略 + 状态栏瞬时反馈（上传语义）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted
        const feedback = mountFeedback()
        const png = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' })

        act(() => {
            host.dispatchEvent(dragEvent('drop', [png]))
        })
        expect(editor.store.doc!.layers).toHaveLength(0) // 未注入上传实现：不建层
        expect(feedback.result.current.message).toContain('上传不可用')
    })

    it('注入上传实现：drop 图片解码自然尺寸 1:1 落盒，盒左上角对准释放点折算的场景点', async () => {
        // 解码桩：同步回填自然尺寸（jsdom 无 Image 实载）
        class FakeImage {
            naturalWidth = 0
            naturalHeight = 0
            onload: (() => void) | null = null
            set src(_value: string) {
                this.naturalWidth = 300
                this.naturalHeight = 200
                queueMicrotask(() => this.onload?.())
            }
        }
        const uploaded: { name: string; at: { x: number; y: number }; size: { width: number; height: number } }[] = []
        const scheduler = manualScheduler()
        const editor = new EditorSession({ scheduleFrame: scheduler, uploadHandler: async (file) => `uploaded:${file.name}` })
        // 上传落库走内核公开缝：记录调用面用 spy 断言载荷（字节→URL 转换归宿主实现）
        const uploadSpy = vi.spyOn(editor, 'uploadImageAsLayer').mockImplementation(async (file, options) => {
            uploaded.push({
                name: file.name,
                at: { ...options?.at ?? { x: 0, y: 0 } },
                size: { ...options?.size ?? { width: 0, height: 0 } },
            })
            return ['layers', 0]
        })
        editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
        const { container } = render(
            createElement(CanvasSurface, { editor, onReady: () => {} }),
        )
        const host = container.querySelector('.cn-surface')!
        vi.stubGlobal('Image', FakeImage)
        ;(URL as unknown as Record<string, unknown>).createObjectURL = () => 'blob:mock'
        ;(URL as unknown as Record<string, unknown>).revokeObjectURL = () => {}

        act(() => {
            const png = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' })
            host.dispatchEvent(dragEvent('drop', [png], 20, 10))
        })
        await act(async () => {
            await Promise.resolve()
            await Promise.resolve()
        })
        expect(uploadSpy).toHaveBeenCalledTimes(1)
        expect(uploaded[0]).toMatchObject({ name: 'photo.png', at: { x: 20, y: 10 }, size: { width: 300, height: 200 } })
        vi.unstubAllGlobals()
    })
})
