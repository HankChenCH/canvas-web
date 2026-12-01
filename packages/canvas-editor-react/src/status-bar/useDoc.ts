/**
 * useDoc：文档切片桥（status-bar 域内私有，vue 包 status-bar/useDoc.ts 同源镜像，
 * 与 shared/useSelection 同款模式）。store 订阅切片经 useSyncExternalStore 接线
 * （一次订阅一快照，不手工 setState 拼装），只在 doc 通知（编辑事务/撤销重做/
 * 打开文档）时同步；订阅随组件卸载注销。
 *
 * 域内私有：目前只有状态栏坐标段消费；属性面板将来读同一文档数据时上移 shared
 * （≥2 域共享的切片桥进 shared，包内分域纪律）。
 */
import { useCallback, useSyncExternalStore } from 'react'

import type { Canvas, EditorSession } from '@hankchen/canvas-editor'

const NOTIFY_ON_DOC = (change: { scope: string }): boolean => change.scope === 'doc'

export function useDoc(editor: EditorSession): Canvas | null {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (NOTIFY_ON_DOC(change)) onStoreChange()
            }),
        [editor],
    )
    const getSnapshot = useCallback(() => editor.store.doc, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}
