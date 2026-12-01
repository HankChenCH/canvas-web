// @vitest-environment jsdom
/**
 * useDoc 文档切片桥（status-bar 域内私有，坐标段数据源）：doc 通知（编辑事务/
 * 撤销重做/打开文档）同步、ui 分支（视口/选择）不触动，卸载注销幂等。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { useDoc } from '../../src/status-bar/useDoc'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
    return editor
}

describe('useDoc（文档切片桥）', () => {
    it('初始快照 = 当前文档；编辑事务后切片同步到新文档引用', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useDoc(editor))
        expect(result.current?.width).toBe(800)

        act(() => {
            editor.updateCanvasProp('width', 400)
        })
        expect(result.current?.width).toBe(400)
    })

    it('ui 分支（视口/选择）不触动切片，doc 分支（打开文档）同步', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useDoc(editor))
        const before = result.current

        act(() => {
            editor.store.setViewport({ x: 0, y: 0, zoom: 2 })
            editor.setSelection(['layers', 0])
        })
        expect(result.current).toBe(before)

        act(() => {
            editor.openDocument({ width: 100, height: 80, background: null, layers: [] })
        })
        expect(result.current).not.toBe(before)
        expect(result.current?.width).toBe(100)
    })

    it('卸载注销订阅：退订幂等', () => {
        const editor = makeEditor()
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useDoc(editor))
        const unsubscribe = subscribeSpy.mock.results[0]?.value
        if (unsubscribe === undefined) throw new Error('subscribe 未被调用')
        unmount()
        expect(() => unsubscribe()).not.toThrow()
    })
})
