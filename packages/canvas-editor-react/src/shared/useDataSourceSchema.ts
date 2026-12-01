/**
 * 数据源声明门提示（rows-path-picker 工单 04，spec D1；vue 包 useDataSourceSchema.ts
 * 同源镜像）：未绑 schema 时建表面菜单项的置灰悬停文案——面板「＋」菜单模板表项
 * 门态共用的展示词汇单点（「行数组」徽标同门先例，文案不进数据契约）。
 */
export const DATA_SOURCE_GATE_HINT = '先绑定数据源'

/**
 * useDataSourceSchema / useDataSourceSchemaRejection：schema 声明切片桥（shared
 * 域——状态栏读数段与图层面板建表表单两域共用）。store 订阅切片经 React 官方
 * 外部 store 同步原语 useSyncExternalStore 接线（spec 实现决策 2）：一次订阅一
 * 快照，只在 ui.dataSourceSchema 分支通知（注入/清除/被拒）时同步；订阅随组件
 * 卸载注销。声明随会话（openDocument 不重置），无需挂 doc 通知。拒绝详情与声明
 * 成对置换（死端态整改 2b），两桥同源同分支。
 */
import { useCallback, useSyncExternalStore } from 'react'

import type { DataSourceSchemaRejection, EditorSession, ExpressionSchemaNode } from '@hankchen/canvas-editor'

export function useDataSourceSchema(editor: EditorSession): ExpressionSchemaNode | null {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'ui' && change.branch === 'dataSourceSchema') onStoreChange()
            }),
        [editor],
    )
    const getSnapshot = useCallback(() => editor.store.ui.dataSourceSchema, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}

/** 声明拒绝详情桥（声明被拒呈现面，2b）：null = 未注入/已编译/已清除 */
export function useDataSourceSchemaRejection(editor: EditorSession): DataSourceSchemaRejection | null {
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'ui' && change.branch === 'dataSourceSchema') onStoreChange()
            }),
        [editor],
    )
    const getSnapshot = useCallback(() => editor.store.ui.dataSourceSchemaRejection, [editor])

    return useSyncExternalStore(subscribe, getSnapshot)
}
