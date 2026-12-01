// @vitest-environment jsdom
/**
 * useHistory 切片桥测试（useSyncExternalStore 接线）：两个布尔都随 doc 分支变更
 * 同步（transact/undo/redo/打开文档是仅有的改栈入口，都以 doc 通知收口）；ui 分支
 * （相机/选择）不改栈；卸载注销订阅。期望值独立来源：内核 store.canUndo/canRedo
 * 读数与手工驱动的 transact/undo/redo 序列。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type Canvas, type DocRecipe, type FrameScheduler } from '@hankchen/canvas-editor'

import { useHistory } from '../../src/shared/useHistory'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    return new EditorSession({ scheduleFrame: nullScheduler })
}

const doc = (): Canvas => ({ width: 100, height: 80, background: null, layers: [] })

const addLayer = (priority: number): DocRecipe => (draft) => {
    draft.layers.push({
        type: 'TextLayer',
        name: '',
        visible: true,
        priority,
        shape: {
            width: 10,
            height: 10,
            autoWidth: false,
            autoHeight: false,
            lineHeight: 1.2,
            padding: { top: 0, bottom: 0, left: 0, right: 0 },
            border: { top: null, bottom: null, left: null, right: null },
            backgroundColor: null,
        },
        align: { horizontal: 'left', vertical: 'top' },
        position: { anchor: 'top-left', x: 0, y: 0 },
        text: 'x',
        expression: null,
        font: '',
        fontSize: 12,
        fontColor: '#000000',
        angle: 0,
        autowrap: false,
    })
}

describe('useHistory（历史可用态桥）', () => {
    it('初始双向不可用；transact/undo/redo 后两个布尔联动', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useHistory(editor))

        expect(result.current.canUndo).toBe(false)
        expect(result.current.canRedo).toBe(false)

        act(() => {
            editor.openDocument(doc())
        })
        expect(result.current.canUndo).toBe(false)

        act(() => {
            editor.store.transact(addLayer(10))
        })
        expect(result.current.canUndo).toBe(true)
        expect(result.current.canRedo).toBe(false)

        act(() => {
            editor.undo()
        })
        expect(result.current.canUndo).toBe(false)
        expect(result.current.canRedo).toBe(true)

        act(() => {
            editor.redo()
        })
        expect(result.current.canUndo).toBe(true)
        expect(result.current.canRedo).toBe(false)
    })

    it('ui 分支变更不触动可用态（相机/选择不改历史栈）', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useHistory(editor))

        act(() => {
            editor.openDocument(doc())
            editor.panBy(-10, 0)
            editor.setSelection(['layers', 0])
        })
        expect(result.current.canUndo).toBe(false)
        expect(result.current.canRedo).toBe(false)
    })

    it('打开新文档清空双栈：可用态归零', () => {
        const editor = makeEditor()
        act(() => {
            editor.openDocument(doc())
            editor.store.transact(addLayer(10))
            editor.undo()
        })

        const { result } = renderHook(() => useHistory(editor))
        expect(result.current.canRedo).toBe(true)

        act(() => {
            editor.openDocument(doc())
        })
        expect(result.current.canUndo).toBe(false)
        expect(result.current.canRedo).toBe(false)
    })

    it('卸载注销订阅，退订幂等', () => {
        const editor = makeEditor()
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useHistory(editor))
        const unsubscribe = subscribeSpy.mock.results[0]!.value
        unmount()

        expect(() => unsubscribe()).not.toThrow()
    })
})
