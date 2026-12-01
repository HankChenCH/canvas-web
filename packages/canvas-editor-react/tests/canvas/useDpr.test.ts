// @vitest-environment jsdom
/**
 * DPR 桥测试：watchDprChanges 回调版（含首次注册 + 分辨率媒体查询自再注册）与
 * useDpr hook 版（useSyncExternalStore 接线——快照值随 dpr 变更刷新，卸载注销）。
 * matchMedia 用桩登记监听供手动触发（vue 包 CanvasSurface mount 测试同款手法）。
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { useDpr, watchDprChanges } from '../../src/canvas/useDpr'

const dprListeners = new Set<() => void>()

beforeEach(() => {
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
})

function setDevicePixelRatio(value: number): void {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value })
}
function fireDprChange(): void {
    for (const listener of [...dprListeners]) listener()
}

afterEach(() => {
    cleanup()
    setDevicePixelRatio(1)
    dprListeners.clear()
})

describe('watchDprChanges（回调版）', () => {
    it('注册即回调当前 dpr；dpr 变更后经媒体查询自再注册跟进', () => {
        setDevicePixelRatio(2)
        const seen: number[] = []
        const stop = watchDprChanges((dpr) => seen.push(dpr))
        expect(seen).toEqual([2])

        setDevicePixelRatio(3)
        fireDprChange()
        expect(seen).toEqual([2, 3])
        stop()
    })

    it('取消函数幂等且停掉媒体查询监听', () => {
        const seen: number[] = []
        const stop = watchDprChanges((dpr) => seen.push(dpr))
        stop()
        stop()
        const count = seen.length
        setDevicePixelRatio(4)
        fireDprChange()
        expect(seen).toHaveLength(count)
    })
})

describe('useDpr（hook 版）', () => {
    it('快照返回当前 dpr，变更后重渲染拿到新值', () => {
        setDevicePixelRatio(2)
        const { result } = renderHook(() => useDpr())
        expect(result.current).toBe(2)

        setDevicePixelRatio(3)
        act(() => {
            fireDprChange()
        })
        expect(result.current).toBe(3)
    })

    it('卸载注销订阅：dpr 变更不再触达', () => {
        setDevicePixelRatio(2)
        const { result, unmount } = renderHook(() => useDpr())
        expect(result.current).toBe(2)
        unmount()

        setDevicePixelRatio(4)
        fireDprChange()
        expect(result.current).toBe(2)
    })
})
