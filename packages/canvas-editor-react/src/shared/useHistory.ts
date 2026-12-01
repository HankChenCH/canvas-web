/**
 * useHistory：历史可用态的响应式桥（useViewport/useSelection 同款模式）。
 * 两个布尔都随 doc 分支变更同步——transact/undo/redo/打开文档是仅有的改栈
 * 入口，且都以 doc 通知收口；ui 分支（选择/相机/拖动会话）不改栈。
 * store 订阅切片经 useSyncExternalStore 接线（一次订阅一快照），订阅随组件
 * 卸载注销。
 */
import { useCallback, useSyncExternalStore } from 'react'

import type { EditorSession } from '@hankchen/canvas-editor'

export interface HistoryAvailability {
    canUndo: boolean
    canRedo: boolean
}

export function useHistory(editor: EditorSession): HistoryAvailability {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope !== 'doc') return
                onStoreChange()
            }),
        [editor],
    )
    const getCanUndo = useCallback(() => editor.store.canUndo, [editor])
    const getCanRedo = useCallback(() => editor.store.canRedo, [editor])

    const canUndo = useSyncExternalStore(subscribe, getCanUndo)
    const canRedo = useSyncExternalStore(subscribe, getCanRedo)
    return { canUndo, canRedo }
}
