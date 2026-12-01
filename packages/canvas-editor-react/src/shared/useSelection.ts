/**
 * useSelection：选择切片的响应式桥（与 useViewport 同款模式）。store 订阅切片经
 * React 官方外部 store 同步原语 useSyncExternalStore 接线（spec 实现决策 2）：
 * 一次订阅一快照，不手工 setState 拼装。快照直读内核 store.ui.selection（immer
 * 冻结引用，变更即换引用），只在 ui.selection 分支或 doc 变更（打开文档会重置
 * 选择）时通知；订阅随组件卸载注销。
 */
import { useCallback, useSyncExternalStore } from 'react'

import type { EditorSession, LayerPath } from '@hankchen/canvas-editor'

export function useSelection(editor: EditorSession): LayerPath | null {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'selection')) {
                    onStoreChange()
                }
            }),
        [editor],
    )
    const getSnapshot = useCallback(() => editor.store.ui.selection, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}
