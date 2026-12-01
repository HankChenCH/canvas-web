/**
 * useFindSession：查找会话切片的响应式桥（工票 20261201-fee5，vue 包
 * canvas/useFindSession.ts 同源镜像；useSelection/useViewport 同款模式）。
 * store 订阅切片经 useSyncExternalStore 接线（一次订阅一快照），只在 ui.find
 * 分支或 doc 变更（替换改写文本 → 派生命中集变化；打开文档整体重置会话）时通知；
 * 订阅随组件卸载注销。
 *
 * 五个读数全部是内核口的快照（open/query/replacement 直读 ui.find，matches/
 * cursor 经 listFindMatches/findCursor 派生口）——不驻留第二事实源，每次变更
 * 现算重取（内核派生不驻留语义的面板投影）。快照以复合对象缓存（通知驱动版本
 * 号失效），一次订阅一快照。
 */
import { useCallback, useRef, useSyncExternalStore } from 'react'

import type { EditorSession, FindTextHit } from '@hankchen/canvas-editor'

export interface FindSessionSlice {
    /** 会话开合（⌘F 分派开 / Esc 关） */
    open: boolean
    query: string
    replacement: string
    /** 派生命中列表（视觉序，命中 = path + 偏移对） */
    matches: readonly FindTextHit[]
    /** 当前游标（内核读侧钳位后的快照：越界落末处/首处，空命中为 0） */
    cursor: number
}

export function useFindSession(editor: EditorSession): FindSessionSlice {
    const versionRef = useRef(0)
    const cacheRef = useRef<{ version: number; snapshot: FindSessionSlice } | null>(null)

    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'find')) {
                    versionRef.current += 1
                    onStoreChange()
                }
            }),
        [editor],
    )

    const getSnapshot = useCallback((): FindSessionSlice => {
        const cached = cacheRef.current
        if (cached !== null && cached.version === versionRef.current) return cached.snapshot
        const find = editor.store.ui.find
        const snapshot: FindSessionSlice = {
            open: find.open,
            query: find.query,
            replacement: find.replacement,
            matches: editor.listFindMatches(),
            cursor: editor.findCursor,
        }
        cacheRef.current = { version: versionRef.current, snapshot }
        return snapshot
    }, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}
