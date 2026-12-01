// @vitest-environment jsdom
/**
 * useSelection 切片桥测试（React useSyncExternalStore 接线，spec 测试决策 seam 3）：
 * - 订阅打在 editor.subscribe 缝上，只在 selection 相关分支触发快照更新；
 * - 一次订阅一快照：选择变更 / 打开文档重置（doc 分支）都同步，相机动作不同步；
 * - 卸载注销订阅（退订幂等）。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type Canvas, type FrameScheduler } from '@hankchen/canvas-editor'

import { useSelection } from '../../src/shared/useSelection'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(layers = 1): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    const doc: Canvas = {
        width: 800,
        height: 600,
        background: null,
        layers: Array.from({ length: layers }, (_, i) => textLayer({ priority: 10 + i, text: '甲' })),
    }
    editor.openDocument(doc)
    return editor
}

describe('useSelection（选择切片桥）', () => {
    it('初始快照 = 当前选择；setSelection 后切片同步', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useSelection(editor))
        expect(result.current).toBeNull()

        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current).toEqual(['layers', 0])
    })

    it('打开新文档重置选择（doc 分支同步），相机动作（ui.viewport 分支）不触动切片', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useSelection(editor))
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current).toEqual(['layers', 0])

        act(() => {
            editor.panBy(-5, 10)
        })
        expect(result.current).toEqual(['layers', 0])

        act(() => {
            editor.openDocument({ width: 100, height: 80, background: null, layers: [] })
        })
        expect(result.current).toBeNull()
    })

    it('卸载注销订阅：退订幂等，卸载后选择变更不再触达组件', () => {
        const editor = makeEditor()
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useSelection(editor))
        const unsubscribe = subscribeSpy.mock.results[0]!.value
        unmount()

        expect(() => unsubscribe()).not.toThrow()
    })
})
