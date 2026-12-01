// @vitest-environment jsdom
/**
 * useShortcuts 绑定桥测试（react 镜像，语义对齐 vue 包同名桥）：
 * - window keydown → KeyboardEvent 折算 → 内核 classifyEditorShortcut → 分派；
 * - 命中才 preventDefault（Ctrl/Cmd+Z 撤销 / Shift 重做；命中拦默认）；
 * - 让路场景：焦点在输入框（editableTarget）按键不拦不动作；
 * - helpShortcuts（⌘/）路由到帮助面板单例开合态，不经内核 dispatcher；
 * - 武装动作（T）经内核置待命态 + 桥补状态栏瞬时提示；
 * - 卸载后监听注销（重复派发不再触发动作）。
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EditorSession, type DocRecipe, type FrameScheduler } from '@hankchen/canvas-editor'

import { useShortcuts } from '../../src/shared/useShortcuts'
import { ARM_LAYER_CREATE_HINT } from '../../src/shared/shortcutsHelp'
import { useShortcutsHelp } from '../../src/shared/useShortcutsHelp'
import { useTransientFeedback } from '../../src/shared/useTransientFeedback'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [] })
    return editor
}

/** 建一步历史的 transact 配方（一个文本层）——历史驱动走内核公开事务缝 */
const addOneTextLayer = (): DocRecipe => (draft) => {
    draft.layers.push({
        type: 'TextLayer',
        name: '',
        visible: true,
        priority: 10,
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

const press = (init: KeyboardEventInit & { keyCode?: number }, target: EventTarget = window): boolean => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    // 事件 target = 派发元素（冒泡到 window 监听器）；返回是否被 preventDefault
    return !target.dispatchEvent(event)
}

// 本环境 vitest 未开 globals：RTL 不自动 cleanup——window 级监听器必须随用例
// 卸载，否则泄漏监听器会拦下后续用例的派发（真泄漏,测试自身纪律）
afterEach(() => {
    cleanup()
})

describe('useShortcuts：折算 → 分类 → 分派', () => {
    it('Ctrl/Cmd+Z 撤销、Ctrl/Cmd+Shift+Z 重做（命中拦默认）', () => {
        const editor = makeEditor()
        renderHook(() => useShortcuts(editor))
        act(() => {
            editor.store.transact(addOneTextLayer())
        })
        expect(editor.store.canUndo).toBe(true)

        expect(press({ key: 'z', metaKey: true })).toBe(true)
        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(editor.store.canRedo).toBe(true)

        expect(press({ key: 'z', ctrlKey: true, shiftKey: true })).toBe(true)
        expect(editor.store.doc!.layers).toHaveLength(1)
    })

    it('焦点在输入框按键放行（editableTarget 让路），历史不动', () => {
        const editor = makeEditor()
        act(() => {
            editor.store.transact(addOneTextLayer())
        })
        renderHook(() => useShortcuts(editor))

        const input = document.createElement('input')
        document.body.appendChild(input)
        expect(press({ key: 'z', metaKey: true }, input)).toBe(false)
        expect(editor.store.doc!.layers).toHaveLength(1)
        input.remove()
    })

    it('⌘/ 路由到帮助面板单例开合（不经内核 dispatcher）', () => {
        const editor = makeEditor()
        renderHook(() => useShortcuts(editor))
        const executeSpy = vi.spyOn(editor, 'executeShortcut')

        expect(press({ key: '/', metaKey: true })).toBe(true)
        const help = renderHook(() => useShortcutsHelp())
        expect(help.result.current.open).toBe(true)
        expect(executeSpy).not.toHaveBeenCalled()
    })

    it('武装动作 T：内核置待命态 + 瞬时反馈提示武装操作方式', () => {
        const editor = makeEditor()
        renderHook(() => useShortcuts(editor))
        const feedback = renderHook(() => useTransientFeedback())

        // act 包裹派发：监听器在 React 树外触发 store 变更，act 保证重渲染后取值
        let prevented = false
        act(() => {
            prevented = press({ key: 't', code: 'KeyT' })
        })
        expect(prevented).toBe(true)
        expect(editor.store.ui.armedCreate).toBe('TextLayer')
        expect(feedback.result.current.message).toBe(ARM_LAYER_CREATE_HINT)
    })

    it('卸载注销监听：重复派发不再触发动作', () => {
        const editor = makeEditor()
        const { unmount } = renderHook(() => useShortcuts(editor))
        unmount()

        expect(press({ key: 'z', metaKey: true })).toBe(false)
    })
})
