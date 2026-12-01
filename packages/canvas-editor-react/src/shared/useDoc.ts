/**
 * useDoc：文档切片桥（vue 包 status-bar/useDoc.ts 同源镜像，与 shared/useSelection
 * 同款模式）。store 订阅切片经 useSyncExternalStore 接线（一次订阅一快照，不手工
 * setState 拼装），只在 doc 通知（编辑事务/撤销重做/打开文档）时同步；订阅随组件
 * 卸载注销。
 *
 * 住 shared（原 status-bar 域内私有，工单 20261201-0433 上移）：文档交换 hook
 * （useDocumentExchange）与状态栏坐标段 ≥2 处消费同一文档切片，按包内分域纪律
 * 上移（文件头注预告的迁移动作）；镜像对位差异：vue 侧仍住 status-bar 域内
 * （vue 无文档交换 composable，无跨域消费），符号不出两包出口面，出口对等不受
 * 影响。消费域只读快照，装载/取出操作一律走 useDocumentExchange。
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
