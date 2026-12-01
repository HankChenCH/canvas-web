/**
 * useViewport：视口切片的响应式桥。store 订阅切片经 useSyncExternalStore 接线
 * （一次订阅一快照），只在 ui.viewport 分支变更时通知；订阅随组件卸载注销。
 */
import { useCallback, useSyncExternalStore } from 'react'

import type { EditorSession, Viewport } from '@hankchen/canvas-editor'

export function useViewport(editor: EditorSession): Viewport {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'ui' && change.branch === 'viewport') {
                    onStoreChange()
                }
            }),
        [editor],
    )
    const getSnapshot = useCallback(() => editor.store.ui.viewport, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}
