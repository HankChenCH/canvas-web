/**
 * usePropertyPanel：属性面板的响应式桥（vue 包 usePropertyPanel 同源镜像）。
 * store 订阅切片经 React 官方外部 store 同步原语 useSyncExternalStore 接线
 * （spec 实现决策 2）：一次订阅一快照，不手工 setState 拼装；订阅随组件卸载
 * 注销。vue 版 computed 切片的对位 = 快照上的渲染期派生（immer 冻结引用保证
 * 无关图层变更时 resolveLayer 返回同一引用，下游 useMemo 以引用为依赖短路）。
 *
 * - 未选中图层时目标为画布级（宽/高字段组）；未打开文档时字段组为空。
 * - commit 是面板唯一提交口，一切文档编辑分派到内核 action（updateSpec/
 *   updateData/updateDataExpression/updateCanvasProp），面板零直改：live 提交
 *   带 mergeKey（选中路径 + 字段路径，跨层/跨字段互不合并）合并为一步历史，
 *   final（change/blur）收口。
 * - 选择切换时闭合未收口的事务：字段组件按选择重挂载会丢掉 blur，此处兜底
 *   闭合，避免同键事务跨选择会话并入旧步。
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'

import {
    pathsEqual,
    resolveLayer,
    resolveRowsPathStartSchema,
    type Canvas,
    type EditorSession,
    type Layer,
    type LayerBox,
    type LayerPath,
    type ResourceStatusMap,
    type TextEditingSession,
} from '@hankchen/canvas-editor'

import {
    CANVAS_FIELD_SECTIONS,
    EMPTY_CANVAS_BACKGROUND,
    fieldSectionsForPath,
    type FieldDef,
    type FieldSection,
} from './fieldSchema'
import { expressionCompletionSource, expressionFieldContext } from '../shared/expressionContext'
import { selectionFieldMergeKey } from '../shared/mergeKey'
import { rowsPathPickerSource, rowsPathValueDrifts } from '../shared/rowsPathPickerSource'
import type { CompletionSource } from '../shared/completion'

export type { FieldDef, FieldSection } from './fieldSchema'

export interface PropertyPanelBinding {
    /** 当前选中路径；null = 画布级目标 */
    readonly selection: LayerPath | null
    /** 选中层的领域对象切片；未选中 null */
    readonly layer: Layer | null
    /** 文档画布（画布级字段读值）；未打开文档 null */
    readonly canvas: Canvas | null
    /** 当前目标的字段组：选中层按 type/角色过滤，画布级为宽/高，无文档为空 */
    readonly sections: readonly FieldSection[]
    /**
     * 选中层的绝对盒：EditorSession.layerBoxAt 的切片，与画布 gizmo 同源——
     * 自适应高的禁用态显示值据此计算。模板子树经 previewCanvas 解析为预览盒
     * （isPreviewBox 驱动区分展示）。
     */
    readonly layerBox: LayerBox | null
    /** 选中路径是否落在模板子树（layerBoxAt 届时返回预览盒而非文档盒） */
    readonly isPreviewBox: boolean
    /**
     * 当前目标的补全候选源：随选中路径切换上下文（根层 = 根候选集 / 模板格
     * 内容层 = 行候选集）；未注入声明为 null。
     */
    readonly completionSource: CompletionSource | null
    /**
     * rowsPath 字段的级联点选候选源：起点三分流判别（根层表 = 载荷根 schema；
     * 嵌套表 = 外层行 schema 行相对；判别降级 null）+ 剪枝枚举件按前缀供给。
     * 起点 null = null 源（门态，菜单钮不渲染）。
     */
    readonly rowsPathSource: CompletionSource | null
    /**
     * 已提交 rowsPath 的漂移态：模板表选中态下按起点三分流判已提交值——枚举
     * 不出或终点非数组 = true（回显标红，菜单照常可开可重选）；未绑声明/字段
     * 面外（非模板表目标）恒 false（门态弱提示替代标红）。
     */
    readonly rowsPathDrifted: boolean
    /** 锚点折叠区开合（store ui 分支投影，会话内记忆） */
    readonly anchorExpanded: boolean
    /**
     * 资源物化状态切片（store ui 分支投影）：宿主从渲染端物化状态机桥接注入，
     * padding 行占位态动态提示的物化维度事实源。
     */
    readonly resourceStatuses: ResourceStatusMap
    /**
     * 会话内容独占（ADR 0019 门面）：编辑会话在场且选中层即编辑层 → 内容面
     * 锁定（data 字段与模式段 disabled，显示随会话活标志/文档现值，退出后随
     * 文档通知追平）。会话保持但选择走开（显示别的层）不锁。
     */
    readonly contentLocked: boolean
    /** 锁定时的模式显示源：编辑会话对象（活标志 = expression），非锁定为 null */
    readonly editingSession: TextEditingSession | null
    /** 数据字段当前取值方式（锁定期随会话活标志，否则随层标记态）；非 data 字段恒 false */
    isDataMarked(field: FieldDef): boolean
    /** 面板唯一提交口：final = 收口提交（change/blur），否则按 mergeKey 合并累积 */
    commit(field: FieldDef, value: unknown, final: boolean): void
    /**
     * 数据字段取值方式切换：语义经内核 toggleDataMode 收口——非会话期正常切换
     * （一步历史），编辑会话期命中编辑层只翻会话活标志（零文档变更零历史步，
     * 防御性路由）。仅 data 字段且有选中目标时生效。
     */
    toggleDataMode(field: FieldDef): void
    /** 锚点折叠区开合（写 store ui 分支，不进历史） */
    setAnchorExpanded(open: boolean): void
}

/** 切片订阅分支判定的模块级单件（引用稳定 → subscribe 不随渲染重挂） */
const NOTIFY_ON_DOC = (change: { scope: string }): boolean => change.scope === 'doc'
const NOTIFY_ON_ANCHOR = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'ui' && change.branch === 'anchorExpanded'
const NOTIFY_ON_SCHEMA = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'ui' && change.branch === 'dataSourceSchema'
const NOTIFY_ON_RESOURCE = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'resourceStatuses')
const NOTIFY_ON_EDITING = (change: { scope: string; branch?: string }): boolean =>
    change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'editing')

/** 一次订阅一快照：分支过滤订阅 + 快照直读（vue 版 shallowRef 镜像的对位） */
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

export function usePropertyPanel(editor: EditorSession): PropertyPanelBinding {
    const doc = useEditorSlice(editor, () => editor.store.doc, NOTIFY_ON_DOC)
    /** 选择切片订阅：选择切换（含清空）即同步闭合开放事务——字段组件随选择
     * 重挂载会丢掉 blur，此处兜底闭合，避免同键事务跨选择会话并入旧步 */
    const closeMergeOnSelection = useCallback(
        (change: { scope: string; branch?: string }): boolean => {
            if (change.scope === 'ui' && change.branch === 'selection') {
                editor.store.closeMerge()
                return true
            }
            return change.scope === 'doc'
        },
        [editor],
    )
    const selection = useEditorSlice(editor, () => editor.store.ui.selection, closeMergeOnSelection)
    const anchorExpanded = useEditorSlice(editor, () => editor.store.ui.anchorExpanded, NOTIFY_ON_ANCHOR)
    /** 数据源 schema 声明（注入缝，会话态）：补全候选源的唯一来源 */
    const dataSourceSchema = useEditorSlice(editor, () => editor.store.ui.dataSourceSchema, NOTIFY_ON_SCHEMA)
    /** 资源物化状态切片（注入缝，会话态）：padding 行占位态提示的物化维度 */
    const resourceStatuses = useEditorSlice(editor, () => editor.store.ui.resourceStatuses, NOTIFY_ON_RESOURCE)
    /**
     * 编辑会话投影：镜像整个会话对象——pill/内核 toggleDataMode 翻标志 = 原位
     * 换新对象，锁定段的模式显示随翻转立即重算。doc 通知一并重读（契约注记：
     * openDocument 清会话只发 doc 通知）。
     */
    const editingSession = useEditorSlice(editor, () => editor.store.ui.editing, NOTIFY_ON_EDITING)

    const layer = useMemo<Layer | null>(
        () => (doc !== null && selection !== null ? resolveLayer(doc, selection) : null),
        [doc, selection],
    )

    const canvas = doc

    const sections = useMemo<readonly FieldSection[]>(() => {
        if (layer !== null && selection !== null) return fieldSectionsForPath(selection, layer)
        return doc !== null ? CANVAS_FIELD_SECTIONS : []
    }, [layer, selection, doc])

    const layerBox = useMemo<LayerBox | null>(
        () => (selection !== null && doc !== null ? editor.layerBoxAt(selection) : null),
        [editor, selection, doc],
    )

    /**
     * 当前选中目标的补全候选源：按选中路径判定上下文（根层 = 根候选集；模板格
     * 内容层 = 行候选集），包裹内核枚举器成 CompletionSource。schema 未注入/
     * 被拒（null）= null 源，字段侧浮层恒闭。
     */
    const completionSource = useMemo<CompletionSource | null>(() => {
        if (dataSourceSchema === null) return null
        return expressionCompletionSource(dataSourceSchema, expressionFieldContext(dataSourceSchema, doc, selection))
    }, [dataSourceSchema, doc, selection])

    /**
     * rowsPath 起点三分流判别：点选候选源与漂移判定的共享起点（同一快照切片，
     * 一次求值两处消费）。
     */
    const rowsPathStartSchema = useMemo(
        () => resolveRowsPathStartSchema(doc, selection, dataSourceSchema),
        [doc, selection, dataSourceSchema],
    )

    /**
     * rowsPath 字段的级联点选候选源：剪枝枚举件按前缀供给（候选面剪枝至「通往
     * 行数组的路径」，数组终点带 type 'array' 语义标记，「行数组」徽标文案归
     * 组件呈现层映射）。schema 未注入 = null 源；判别降级 = null 源（门态）。
     */
    const rowsPathSource = useMemo<CompletionSource | null>(() => rowsPathPickerSource(rowsPathStartSchema), [rowsPathStartSchema])

    /**
     * 已提交 rowsPath 的漂移态：判定作用于已提交值（无输入期概念），仅模板表
     * 目标求值（字段面外恒 false）；未绑声明 = 门态不判漂移（弱提示替代标红）。
     */
    const rowsPathDrifted = useMemo<boolean>(() => {
        const current = layer
        if (current === null || current.type !== 'TableLayer' || current.template === null) return false
        return rowsPathValueDrifts(rowsPathStartSchema, current.rowsPath)
    }, [layer, rowsPathStartSchema])

    // 与内核 isTemplateSubtreePath 同义（path 含 template 段）
    const isPreviewBox = selection?.includes('template') ?? false

    /**
     * 内容面锁定：编辑会话在场且选中层即编辑层。锁定下 data 字段与模式段
     * disabled；模式显示以会话活标志为单一事实源，内容字段读数照常来自文档。
     */
    const contentLocked = editingSession !== null && selection !== null && pathsEqual(editingSession.path, selection)

    const setAnchorExpanded = useCallback(
        (open: boolean): void => {
            editor.store.setAnchorExpanded(open)
        },
        [editor],
    )

    /**
     * 数据字段取值方式派生：锁定期（编辑会话在场且选中层即编辑层）显示随会话
     * 活标志——pill/内核 toggleDataMode 翻转实时随动，层标记态反而滞后（ADR 0019
     * 单一事实源）；否则按领域 expression 标记现态派生（打标/解标动作即时改状态）。
     * 动作口直读 store 现值（vue 版 computed .value 同语义）：同步批次内快照
     * 滞后于此前提交，现值读数免渲染批处理时序依赖。
     */
    const isDataMarked = useCallback(
        (field: FieldDef): boolean => {
            if (!field.data) return false
            const editing = editor.store.ui.editing
            const path = editor.store.ui.selection
            const locked = editing !== null && path !== null && pathsEqual(editing.path, path)
            if (locked) return editing?.expression === true
            const docNow = editor.store.doc
            const current = path !== null && docNow !== null ? resolveLayer(docNow, path) : null
            return current !== null && 'expression' in current && current.expression !== null
        },
        [editor],
    )

    const commit = useCallback(
        (field: FieldDef, value: unknown, final: boolean): void => {
            const docNow = editor.store.doc
            if (!docNow) return
            const path = editor.store.ui.selection
            if (!path) {
                commitCanvasProp(editor, docNow, field, value, final)
                return
            }
            // live 与 final 都带同键：final 值若与最后一次 live 不同则并入本会话，
            // 随后收口——一个输入会话至多一步历史。键格式收口 shared（工具条权威写
            // 同键——双入口交替操作并步的根基）
            const mergeKey = selectionFieldMergeKey(path, field.key)
            if (field.data) {
                if (isDataMarked(field)) {
                    // 表达式态：编辑保持标记（expression + 镜像同改），mergeKey 与
                    // 字面态分键——跨态切换不并入同一步（spec §2）
                    const expressionKey = selectionFieldMergeKey(path, ['data', 'expression'])
                    editor.updateDataExpression(path, value as string | null, { mergeKey: expressionKey })
                    if (final) editor.store.closeMerge(expressionKey)
                    return
                }
                // 静态态：字面写解除标记（updateData 既有语义，标记层不会走到这里）
                editor.updateData(path, value as string | null, { mergeKey })
                if (final) editor.store.closeMerge(mergeKey)
                return
            }
            editor.updateSpec(path, field.key, value, { mergeKey })
            if (final) editor.store.closeMerge(mergeKey)
        },
        [editor, isDataMarked],
    )

    /**
     * 数据字段取值方式切换：分派 editor.toggleDataMode——非会话期正常切换
     * （一步历史），会话期命中编辑层只翻活标志（防御路由）。路径直读 store
     * 现值（同步批次免快照滞后）。
     */
    const toggleDataMode = useCallback(
        (field: FieldDef): void => {
            const path = editor.store.ui.selection
            if (!path || !field.data) return
            editor.toggleDataMode(path)
        },
        [editor],
    )

    function commitCanvasProp(editor: EditorSession, docNow: Canvas, field: FieldDef, value: unknown, final: boolean): void {
        const key = field.key[0]
        if (key === 'background') {
            commitCanvasBackground(editor, docNow, field, value, final)
            return
        }
        if ((key !== 'width' && key !== 'height') || typeof value !== 'number') return
        const mergeKey = `canvas:${key}`
        editor.updateCanvasProp(key, value, { mergeKey })
        if (final) editor.store.closeMerge(mergeKey)
    }

    return {
        selection,
        layer,
        canvas,
        sections,
        layerBox,
        isPreviewBox,
        completionSource,
        rowsPathSource,
        rowsPathDrifted,
        resourceStatuses,
        anchorExpanded,
        contentLocked,
        editingSession,
        isDataMarked,
        commit,
        toggleDataMode,
        setAnchorExpanded,
    }
}

/**
 * 背景分量提交折算回整对象（内核背景键收口）：面板字段键 ['background',
 * color|image]，读取现值折算后整体提交——内核一次 transact 即一步历史；空串/
 * null 值归 null 分量（两分量皆空 = 清背景，内核归一门同门）。mergeKey 按分量
 * （跨分量互不合并，色/图各自 live 会话独立收口）。
 */
function commitCanvasBackground(
    editor: EditorSession,
    canvas: Canvas | null,
    field: FieldDef,
    value: unknown,
    final: boolean,
): void {
    const part = field.key[1]
    if (part !== 'color' && part !== 'image') return
    const current = canvas?.background ?? EMPTY_CANVAS_BACKGROUND
    const normalized = typeof value === 'string' && value !== '' ? value : null
    const next = { ...current, [part]: normalized }
    const mergeKey = `canvas:background.${part}`
    editor.updateCanvasProp('background', next, { mergeKey })
    if (final) editor.store.closeMerge(mergeKey)
}
