// @vitest-environment jsdom
/**
 * useViewport 切片桥测试（useSyncExternalStore 接线）：只在 ui.viewport 分支同步；
 * doc 变更（打开文档）不触动视口切片；卸载注销订阅。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { useViewport } from '../../src/shared/useViewport'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    return new EditorSession({ scheduleFrame: nullScheduler })
}

describe('useViewport（视口切片桥）', () => {
    it('初始返回恒等视口，相机动作后切片同步更新', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useViewport(editor))
        expect(result.current).toEqual({ x: 0, y: 0, zoom: 1 })

        act(() => {
            editor.panBy(-5, 10)
        })
        expect(result.current).toEqual({ x: 5, y: -10, zoom: 1 })
    })

    it('订阅只在 ui.viewport 分支变更时同步（doc 变更不触动视口切片）', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useViewport(editor))

        act(() => {
            editor.panBy(-5, 10)
            editor.openDocument({ width: 100, height: 80, background: null, layers: [] })
        })
        expect(result.current).toEqual({ x: 5, y: -10, zoom: 1 })
    })

    it('卸载注销订阅，退订幂等', () => {
        const editor = makeEditor()
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useViewport(editor))
        const unsubscribe = subscribeSpy.mock.results[0]!.value
        unmount()

        expect(() => unsubscribe()).not.toThrow()
    })
})
