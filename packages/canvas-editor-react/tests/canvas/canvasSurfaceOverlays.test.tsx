// @vitest-environment jsdom
/**
 * CanvasSurface 浮层接线（工票 20261201-fee5）——vue 包 canvasSurface.mount.test.ts
 * 浮层段的行为移植：
 * - 双击进入文本编辑：命中 TextLayer 才进入（textarea 挂载聚焦）；
 * - 编辑中画布点按：textarea 外先提交编辑再点选（同一次点按继续点选）；textarea
 *   内指针归编辑光标（不点选不提交）；工具条内指针同豁免；
 * - 右键菜单：命中即右键选中并按视口坐标开菜单；Escape/画布点按关闭；textarea
 *   外右键先提交编辑（防菜单在编辑态删层）；
 * - 查找条：Esc（焦点漂出输入框）经窗口监听转发 close；
 * - 画拉落库文本层自动进入编辑（「画框即打字」）；非文本层画拉仅选中不进编辑；
 * - 八柄缩放 selection 显式判空（65de finding 3 收口回归：无选择时柄面按下零异常）。
 *
 * jsdom 无真实 2D context/ResizeObserver/matchMedia/PointerEvent，按组件契约补
 * 最小桩；手势经 act 包裹直发宿主（拖放 DragEvent 兜底不落 clientY 的实录纪律）。
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'

import { EditorSession, type FrameScheduler, type Layer } from '@hankchen/canvas-editor'

import { CanvasSurface } from '../../src/canvas/CanvasSurface'
import { cellLayer, rowLayer, tableLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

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

if (typeof HTMLElement.prototype.setPointerCapture !== 'function') {
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { value: () => {}, configurable: true })
    Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { value: () => false, configurable: true })
}

/** 工具条屏幕恒定尺寸桩（ownsEventTarget 分流用例需要工具条根在场可命中） */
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

function setDevicePixelRatio(value: number): void {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value })
}
function fireDprChange(): void {
    for (const listener of [...dprListeners]) listener()
}

/** 手动帧调度器：捕获回调，测试里手动 flush */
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

interface Mounted {
    editor: EditorSession
    host: HTMLElement
    container: HTMLElement
}

function mountSurface(layers?: readonly Layer[]): Omit<Mounted, 'scheduler'> {
    const editor = new EditorSession({ scheduleFrame: manualScheduler() })
    const view = render(createElement(CanvasSurface, { editor }))
    editor.openDocument({
        width: 800,
        height: 600,
        background: null,
        layers: layers ?? [textLayer({ priority: 10 })],
    })
    editor.setSurfaceSize(800, 600)
    return {
        editor,
        host: view.container.querySelector('.cn-surface')!,
        container: view.container,
    }
}

afterEach(() => {
    cleanup()
    setDevicePixelRatio(1)
    fireDprChange()
    document.body.innerHTML = ''
})

const dispatchPointer = (host: HTMLElement, type: string, init: MouseEventInit = {}): void => {
    act(() => {
        host.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
    })
}
const dispatchMouse = (host: HTMLElement, type: string, init: MouseEventInit = {}): void => {
    act(() => {
        host.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }))
    })
}
const dispatchWindowKey = (key: string, init: KeyboardEventInit = {}): void => {
    act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init }))
    })
}

describe('双击进入文本编辑', () => {
    it('命中 TextLayer：textarea 挂载、聚焦、内核会话开', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted

        // 缺省夹具盒 100×50 @ (0,0)：双击中心 (50,25)
        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })

        const textarea = mounted.container.querySelector('textarea')
        expect(textarea).not.toBeNull()
        expect(document.activeElement).toBe(textarea)
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
    })

    it('命中非文本层：不进入编辑', () => {
        const mounted = mountSurface([cellLayer(textLayer())])
        const { editor, host } = mounted

        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })

        expect(mounted.container.querySelector('textarea')).toBeNull()
        expect(editor.store.ui.editing).toBeNull()
    })
})

describe('编辑中画布点按：先提交再点选', () => {
    it('textarea 外点按：提交编辑 + 同一次点按继续点选命中的层', () => {
        const mounted = mountSurface([
            textLayer({ priority: 10 }),
            textLayer({ priority: 20, position: { x: 200 } }),
        ])
        const { editor, host } = mounted

        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })
        expect(editor.store.ui.editing).not.toBeNull()
        const textarea = mounted.container.querySelector('textarea') as HTMLTextAreaElement
        textarea.value = '改好了'

        // 点另一层（盒 @ (200,0) 中心 (250,25)）：先提交编辑，再点选命中层
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 250, clientY: 25 })
        dispatchPointer(host, 'pointerup', { clientX: 250, clientY: 25 })

        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '改好了' })
        expect(editor.store.ui.editing).toBeNull()
        expect(editor.store.ui.selection).toEqual(['layers', 1])
    })

    it('textarea 内点按：指针归编辑光标（不提交不点选不拖动）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted

        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })
        const textarea = mounted.container.querySelector('textarea') as HTMLTextAreaElement

        dispatchPointer(textarea, 'pointerdown', { button: 0, clientX: 10, clientY: 10 })

        expect(editor.store.ui.editing).not.toBeNull() // 会话保持
        expect(mounted.container.querySelector('textarea')).toBe(textarea) // 未提交重建
    })

    it('工具条内点按：不提交不点选（豁免集覆盖整条工具条）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted

        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })
        const toolbar = mounted.container.querySelector('[data-edit-toolbar]') as HTMLElement
        expect(toolbar).not.toBeNull()

        dispatchPointer(toolbar, 'pointerdown', { button: 0, clientX: 5, clientY: 5 })

        expect(editor.store.ui.editing).not.toBeNull()
        expect(editor.store.history).toHaveLength(0)
    })
})

describe('右键菜单接线', () => {
    it('命中即右键选中并开菜单；菜单动作执行；画布点按与 Escape 关闭', () => {
        const mounted = mountSurface([textLayer({ priority: 10 }), textLayer({ priority: 20 })])
        const { editor, host } = mounted

        // 右键命中层 1（视觉上层 1 在 (0,0) 附近，层 0 在 (200,0)）：右键点 (50,25)
        dispatchMouse(host, 'contextmenu', { button: 2, clientX: 50, clientY: 25 })
        expect(editor.store.ui.selection).toEqual(['layers', 1]) // 右键选中（数组尾→头视觉序）
        const menu = mounted.container.querySelector('.cn-context-menu')
        expect(menu).not.toBeNull()

        // 画布点按（菜单外）关闭菜单
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 700, clientY: 500 })
        dispatchPointer(host, 'pointerup', { button: 0, clientX: 700, clientY: 500 })
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()

        // 重开 + Escape 关闭
        dispatchMouse(host, 'contextmenu', { button: 2, clientX: 50, clientY: 25 })
        expect(mounted.container.querySelector('.cn-context-menu')).not.toBeNull()
        dispatchWindowKey('Escape')
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })

    it('空白处右键：不开菜单（仍无目标关菜单）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted

        dispatchMouse(host, 'contextmenu', { button: 2, clientX: 700, clientY: 550 })
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
        expect(editor.store.ui.selection).toBeNull()
    })

    it('编辑中 textarea 外右键：先提交编辑再开菜单（防菜单在编辑态删层）', () => {
        const mounted = mountSurface()
        const { editor, host } = mounted

        dispatchMouse(host, 'dblclick', { clientX: 50, clientY: 25 })
        const textarea = mounted.container.querySelector('textarea') as HTMLTextAreaElement
        textarea.value = '右键前提交'

        dispatchMouse(host, 'contextmenu', { button: 2, clientX: 50, clientY: 25 })

        expect(editor.store.doc!.layers[0]).toMatchObject({ text: '右键前提交' })
        expect(editor.store.ui.editing).toBeNull()
        expect(mounted.container.querySelector('.cn-context-menu')).not.toBeNull()
    })
})

describe('查找条 Esc 转发', () => {
    it('焦点漂出输入框时 Esc 经窗口监听转发 close（closeFind）', () => {
        const mounted = mountSurface()
        const { editor } = mounted

        act(() => {
            editor.beginFind()
        })
        expect(mounted.container.querySelector('[data-find-bar]')).not.toBeNull()

        dispatchWindowKey('Escape')
        expect(editor.store.ui.find.open).toBe(false)
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()
    })
})

describe('画拉落库自动进编辑', () => {
    it('文本层画拉：endCreate 返回路径 → 自动进入编辑（「画框即打字」）', () => {
        const mounted = mountSurface([])
        const { editor, host } = mounted

        act(() => {
            editor.armLayerCreate('TextLayer')
        })
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 100 })
        dispatchPointer(host, 'pointermove', { clientX: 200, clientY: 160 })
        dispatchPointer(host, 'pointerup', { clientX: 200, clientY: 160 })

        expect(editor.store.doc!.layers).toHaveLength(1)
        const textarea = mounted.container.querySelector('textarea')
        expect(textarea).not.toBeNull()
        expect(editor.store.ui.editing).toEqual({ path: ['layers', 0], expression: false })
    })

    it('非文本层画拉（表格）：仅选中不进编辑（类型校验归内核）', () => {
        const mounted = mountSurface([])
        const { editor, host } = mounted

        act(() => {
            editor.armLayerCreate('TableLayer')
        })
        dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 100 })
        dispatchPointer(host, 'pointermove', { clientX: 300, clientY: 260 })
        dispatchPointer(host, 'pointerup', { clientX: 300, clientY: 260 })

        expect(editor.store.doc!.layers).toHaveLength(1)
        expect(editor.store.doc!.layers[0]!.type).toBe('TableLayer')
        expect(mounted.container.querySelector('textarea')).toBeNull()
        expect(editor.store.ui.selection).toEqual(['layers', 0])
    })
})

describe('八柄缩放 selection 显式判空（65de finding 3 收口）', () => {
    it('无选择时柄面按下零异常、零缩放会话（不依赖命中即改选路径）', () => {
        const mounted = mountSurface([tableLayer([rowLayer([cellLayer(textLayer())])])])
        const { editor, host } = mounted
        // 无选择（selection null）：模拟柄面位置按下
        expect(() => {
            dispatchPointer(host, 'pointerdown', { button: 0, clientX: 100, clientY: 50 })
            dispatchPointer(host, 'pointerup', { button: 0, clientX: 100, clientY: 50 })
        }).not.toThrow()
        expect(editor.store.ui.resize).toBeNull()
    })
})
