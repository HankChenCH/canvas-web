/**
 * useLayerPanel：图层面板的切片桥（vue 包 layer-panel/useLayerPanel.ts 同源镜像）。
 * store 订阅切片经 React 官方外部 store 同步原语 useSyncExternalStore 接线（spec
 * 实现决策 2）：一次订阅一快照，不手工 setState 拼装；订阅随组件卸载注销。vue 版
 * computed outline 的对位 = doc/lockedPaths 双快照上的渲染期派生（useMemo，immer
 * 冻结引用保证无关变更时引用稳定短路）。
 *
 * - outline：面板大纲（内核 buildLayerOutline 的投影：根层逆序 = 视觉顶在先，
 *   表格行/格保持数组序）。文档任意变更重算（图元量级小，O(n) 可忽略）。
 * - selection/hovered/renaming：与画布命中共享同一 ui 分支——面板点选与画布点选
 *   同源；renaming 是行内重命名会话（beginRename/commitRename 漏斗在内核）。
 * - outline 的 locked 投影入参 = ui.lockedPaths：锁定态住 ui 分支，经订阅随
 *   锁定/解锁实时喂进内核纯投影。
 * - dragover 落点判定的纯函数面（isUpperHalf）随桥导出供单测。
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'

import {
    buildLayerOutline,
    type EditorSession,
    type LayerOutlineNode,
    type LayerPath,
} from '@hankchen/canvas-editor'

export interface LayerPanelBinding {
    readonly outline: readonly LayerOutlineNode[]
    readonly selection: LayerPath | null
    readonly hovered: LayerPath | null
    /** 重命名会话：正在行内改名的根层路径；null = 非编辑态 */
    readonly renaming: LayerPath | null
}

/** 切片订阅分支判定的模块级单件（引用稳定 → subscribe 不随渲染重挂） */
const NOTIFY_ON_DOC = (change: { scope: string }): boolean => change.scope === 'doc'
const NOTIFY_ON_SELECTION = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'selection')
const NOTIFY_ON_HOVERED = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'hovered')
const NOTIFY_ON_RENAMING = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'renaming')
const NOTIFY_ON_LOCKED = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'lockedPaths')

/** 一次订阅一快照：分支过滤订阅 + 快照直读。doc 通知一并重读 ui 切片（契约注记：
 *  openDocument 整体重建 uiValue 只发 doc 通知，镜像在此一并追平——useSelection
 *  同门），否则换文档后旧锁/旧选中误标新文档同下标的层（工单 03 目验抓获） */
function useEditorSlice<T>(editor: EditorSession, read: () => T, notifyOn: (change: { scope: string; branch?: string }) => boolean): T {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (notifyOn(change)) onStoreChange()
            }),
        [editor, notifyOn],
    )
    const getSnapshot = useCallback(read, [editor, read])
    return useSyncExternalStore(subscribe, getSnapshot)
}

export function useLayerPanel(editor: EditorSession): LayerPanelBinding {
    const doc = useEditorSlice(editor, () => editor.store.doc, NOTIFY_ON_DOC)
    const selection = useEditorSlice(editor, () => editor.store.ui.selection, NOTIFY_ON_SELECTION)
    const hovered = useEditorSlice(editor, () => editor.store.ui.hovered, NOTIFY_ON_HOVERED)
    const renaming = useEditorSlice(editor, () => editor.store.ui.renaming, NOTIFY_ON_RENAMING)
    // 锁定集合：outline 的 locked 投影入参——ui 分支态经这里喂进内核纯投影，
    // 锁定/解锁后大纲行立即翻转
    const lockedPaths = useEditorSlice(editor, () => editor.store.ui.lockedPaths, NOTIFY_ON_LOCKED)

    const outline = useMemo<readonly LayerOutlineNode[]>(
        () => (doc !== null ? buildLayerOutline(doc, lockedPaths) : []),
        [doc, lockedPaths],
    )

    return { outline, selection, hovered, renaming }
}

/** dragover 落点判定：指针纵移落在目标行上半吗（行高退化时视为下半——jsdom/
 *  隐藏行兜底） */
export function isUpperHalf(offsetY: number, rowHeight: number): boolean {
    return rowHeight > 0 && offsetY < rowHeight / 2
}
