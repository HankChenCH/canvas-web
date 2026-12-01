/**
 * <LayerPanel>：图层面板（vue 包 layer-panel/LayerPanel.vue 同源镜像）——树形
 * 大纲（根层 = 视觉逆序，表格三层嵌套展开）、拖动重排（根层走 priority 中点
 * 插值 / 行格直接改数组序，两套语义分立；行可跨表、格可跨行——跨容器落点走内核
 * 重建路径同步尺寸）、增删（新增菜单画拉建层、加行/加格走重建路径、删除含子树）、
 * 点选/悬停与画布双向联动、根层行内重命名（双击/hover 铅笔/F2 开会话，Enter·
 * 失焦提交、Esc 取消，会话与漏斗在内核 ui 分支）、显隐/锁定（仅根层，经内核
 * action）、表达式前置（只读内核投影字段，面板零计算）。
 *
 * 新增菜单（shared DropdownMenu 底座）：#trigger 自绘＋方钮、body render-prop
 * 承载共享 rowsPath 表单（模板表项 keepsOpen 交换出表单体），开合/点外收/Esc 收/
 * a11y/键盘导航全归底座；模板表项以数据源声明为门（D1）：未绑 schema 整项置灰
 * + title「先绑定数据源」，判定读 useDataSourceSchema 桥；一级 5 行两段式
 * （文本/图片 ▸ 预设二级，子项分发 armLayerCreate(type, preset) 带档载荷 + 带
 * 档名提示；主体 = armLayerCreate(type) 无 preset 直建，γ 语义）。
 *
 * 拖放约定（与 vue 版同域）：根层拖拽仅从行内六点把手发起（整行禁拖，规避与
 * 行选中/双击重命名手势冲突）；行/格保持整行拖拽。落点约定两域一致：行上半 =
 * insert-before 当前行、下半 = insert-after（面板底经最后一行的下半可达）；
 * 行落点 = 任意行的行节点（同表重排/跨表移动内核自动分流），格落点 = 任意格节点
 * （同行重排/跨行移动同款）。内核对原位/相邻落点自动空转（无历史步）。
 *
 * 视觉沿用 .cn-props 主题命名空间 + Tailwind 工具类（宿主页 @source 扫描编译，
 * vue 版同配方）；行卡片化/把手/重命名输入框样式归 theme.css 的 cn-layers 区块
 * （单源令牌）。
 */
import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from 'react'

import {
    isTemplateSubtreePath,
    pathsEqual,
    type EditorSession,
    type LayerOutlineNode,
    type LayerPath,
} from '@hankchen/canvas-editor'
import { Eye, EyeOff, GripVertical, Lock, LockOpen, Pencil } from 'lucide-react'

import { PanelIcon } from '../shared/PanelIcon'
import { DropdownMenu } from '../shared/DropdownMenu'
import type { DropdownMenuEntry } from '../shared/useDropdownMenu'
import { Tooltip } from '../shared/Tooltip'
import { ARM_LAYER_CREATE_HINT, detectShortcutPlatform, shortcutActionLabel } from '../shared/shortcutsHelp'
import { useTransientFeedback } from '../shared/useTransientFeedback'
import { DATA_SOURCE_GATE_HINT, useDataSourceSchema } from '../shared/useDataSourceSchema'
import { PANEL_ADD_MENU, armLayerCreatePresetHint } from './addMenu'
import { TemplateTableForm } from './TemplateTableForm'
import { isUpperHalf, useLayerPanel } from './useLayerPanel'

export interface LayerPanelProps {
    editor: EditorSession
}

/** 扁平行：大纲树的渲染投影（深度缩进 + 组内序号 + 面板标签） */
interface FlatRow {
    key: string
    node: LayerOutlineNode
    indentLevel: number
    label: string
    /** 组内序号：root = 面板序（内核 moveRootLayer 吃面板坐标）；row = 行数组序；cell = 格数组序 */
    indexInGroup: number
    /** 行节点的宿主表路径（行拖放落点折算 + moveTableRow 入参）；非行 null */
    tablePath: LayerPath | null
    /** 是否落在行模板子树（视觉区分 + 格拖放裁剪） */
    inTemplate: boolean
    draggable: boolean
}

// 键位提示按宿主平台渲染两形态（⇧⌘L 或 Ctrl+Shift+L）：直查注册表，文案不另抄
// 键位；平台不会话中变更，模块级求值一次
const LOCK_HINT = `解锁图层（${shortcutActionLabel('toggleLayerLock', detectShortcutPlatform())}）`
const LOCKED_DELETE_HINT = `图层已锁定（${shortcutActionLabel('toggleLayerLock', detectShortcutPlatform())} 解锁后可删除）`

/**
 * 显示名：根层 name 非空上屏、空串回退派生标签（`TextLayer 1` 式，同类计数只数
 * 根层出现序，与命名与否无关——计数逻辑不动）；行/格 = 容器内序号；内容 = type。
 */
function labelFor(node: LayerOutlineNode, typeOrdinal: number): string {
    switch (node.role) {
        case 'root':
            return node.name !== '' ? node.name : `${node.type} ${typeOrdinal}`
        case 'row':
            return `行 ${Number(node.path[node.path.length - 1]) + 1}`
        case 'templateRow':
            // 前缀图标 + 正式名词（术语红线：行模板）
            return '⌗ 行模板'
        case 'cell':
            return `格 ${Number(node.path[node.path.length - 1]) + 1}`
        case 'content':
            return node.type
    }
}

export function LayerPanel({ editor }: LayerPanelProps): ReactNode {
    const panel = useLayerPanel(editor)

    /** schema 声明切片桥（shared 域）：模板表项门态判定源（D1——未绑 schema 不可
     *  发起建表） */
    const dataSourceSchema = useDataSourceSchema(editor)

    /** 包内瞬时反馈单例（渲染期取一次；React hook 不能在事件处理器内调用——vue
     *  版分发点内联调用的对位）：武装动作直写，状态栏补位显示 */
    const transient = useTransientFeedback()

    // ---- 菜单装配态 ----

    /** 模板表表单开合态：模板表项 keepsOpen 交换出表单体（items 清空、菜单留场）；
     *  表单开合态随菜单收挂即弃（closed 回调重置） */
    const [templateFormOpen, setTemplateFormOpen] = useState(false)

    /** 菜单项装配：面板树形数据面（PANEL_ADD_MENU）装配成底座 DropdownMenuEntry
     *  ——层型项换装两段式 submenu 条目（文本/图片两行）；模板表项 keepsOpen 交换
     *  出表单体；开合/点外收/Esc 收/键盘导航/二级浮层全归底座 */
    const addMenuItems = useMemo<DropdownMenuEntry[]>(() => {
        if (templateFormOpen) return []
        return PANEL_ADD_MENU.map((entry): DropdownMenuEntry => {
            // 模板表项 keepsOpen 交换出表单体；声明为门（D1）：未绑 schema 整项
            // 置灰不可发起，title 取门提示单点，底座跳过置灰项导航、disabled 不触发 run
            if (entry.kind === 'template-table') {
                const gated = dataSourceSchema === null
                return {
                    label: entry.label,
                    title: gated ? DATA_SOURCE_GATE_HINT : entry.title,
                    disabled: gated,
                    dataAttrs: { 'data-add-layer': 'template-table' },
                    keepsOpen: true,
                    run: () => {
                        setTemplateFormOpen(true)
                    },
                }
            }
            // 主体分发（两段式直建段 + 普通项同式）：恒无 preset——γ 语义下面板
            // 一级不再有「自由」档，图片层本体即自由（ADR 0021）
            const dataAttrs = { 'data-add-layer': entry.type }
            const run = (): void => {
                editor.armLayerCreate(entry.type)
                transient.show(ARM_LAYER_CREATE_HINT)
            }
            // 二维码层/表格：普通项无二级
            if (entry.children === undefined) {
                return { label: entry.label, title: entry.title, dataAttrs, run }
            }
            // 文本层/图片层：两段式条目——主体直建 + ▸ 预设二级（子项带档载荷分发
            // + 带档名提示；档名/层型名在分发点已知，取自菜单常量）
            return {
                kind: 'submenu',
                label: entry.label,
                title: entry.title,
                dataAttrs,
                run,
                children: entry.children.map((child): DropdownMenuEntry => ({
                    label: child.label,
                    title: child.title,
                    // 档位说明灰字后缀（字号「40号」/形状「正方形」）走底座 shortcut 槽
                    shortcut: child.shortcut,
                    // 层型键单源：data-add-layer 与主体/run 一致取 entry.type；档种只
                    // 决定档位 id 落哪个 data-* 键
                    dataAttrs: {
                        'data-add-layer': entry.type,
                        ...(child.kind === 'text-preset'
                            ? { 'data-text-preset': child.preset }
                            : { 'data-ratio-preset': child.preset }),
                    },
                    run: () => {
                        editor.armLayerCreate(entry.type, child.preset)
                        transient.show(armLayerCreatePresetHint(entry.label, child.label))
                    },
                })),
            }
        })
    }, [editor, dataSourceSchema, templateFormOpen])

    /** 表单确认：不再直建落层——非空 rowsPath 武装模板表建层（内核
     *  armTemplateTableCreate）+ 关菜单 + 状态栏瞬时提示；落库归画拉 endCreate */
    function onTemplateFormConfirm(rowsPath: string, closeMenu: () => void): void {
        editor.armTemplateTableCreate(rowsPath)
        transient.show(ARM_LAYER_CREATE_HINT)
        closeMenu()
    }

    /** 表单取消：关菜单不武装、零副作用（草稿/错误态随实例收挂即弃） */
    function onTemplateFormCancel(closeMenu: () => void): void {
        setTemplateFormOpen(false)
        closeMenu()
    }

    /** 菜单随收清理（底座 onClosed，Esc/点外/触发钮点收各路）：表单开合态不跨开合残留 */
    function onAddMenuClosed(): void {
        setTemplateFormOpen(false)
    }

    /** 扁平行：大纲树的渲染投影（深度缩进 + 组内序号 + 面板标签 + 表路径归属） */
    const flatRows = useMemo<readonly FlatRow[]>(() => {
        const rows: FlatRow[] = []
        const typeCount = new Map<string, number>()
        function walk(node: LayerOutlineNode, indentLevel: number, indexInGroup: number, tablePath: LayerPath | null): void {
            // 行节点的宿主表 = 去掉尾段 (key, index) 的路径；行模板节点 template 段无
            // 下标（去掉尾段一段）；格/内容继承传入的表路径
            const rowTablePath =
                node.role === 'row'
                    ? (node.path.slice(0, -2) as LayerPath)
                    : node.role === 'templateRow'
                        ? (node.path.slice(0, -1) as LayerPath)
                        : tablePath
            let ordinal = 0
            if (node.role === 'root') {
                ordinal = (typeCount.get(node.type) ?? 0) + 1
                typeCount.set(node.type, ordinal)
            }
            rows.push({
                key: node.path.join('.'),
                node,
                indentLevel,
                label: labelFor(node, ordinal),
                indexInGroup,
                tablePath: rowTablePath,
                inTemplate: isTemplateSubtreePath(node.path),
                draggable: node.role === 'root' || node.role === 'row' || node.role === 'cell',
            })
            node.children.forEach((child, i) => walk(child, indentLevel + 1, i, rowTablePath))
        }
        panel.outline.forEach((root, i) => walk(root, 0, i, null))
        return rows
    }, [panel.outline])

    const hasLayers = flatRows.length > 0

    // ---- 选择/悬停联动（与画布命中共享 ui 分支） ----

    function select(row: FlatRow): void {
        editor.setSelection(row.node.path)
    }

    function hover(row: FlatRow | null): void {
        editor.setHovered(row === null ? null : row.node.path)
    }

    // ---- 增删（内核 action：根层新增置顶 min−1；行/格/模板格新增走重建路径；删除含子树） ----

    /** 表节点的「加行」：缺省行 + 缺省格（带文本内容），行宽=表宽 */
    function addRow(row: FlatRow): void {
        editor.addTableRow(row.node.path)
    }

    /** 行节点的「加格」：缺省格 + 文本内容，行高取最高格 */
    function addCell(row: FlatRow): void {
        editor.addTableCell(row.node.path)
    }

    /** 行模板节点的「加格」：缺省格 + 文本内容，零高度耦合 */
    function addTemplateCell(row: FlatRow): void {
        // 行模板节点路径 ['layers', i, 'template'] → 宿主表路径去掉尾段
        editor.addTemplateCell(row.node.path.slice(0, -1) as LayerPath)
    }

    function remove(row: FlatRow): void {
        editor.deleteLayer(row.node.path)
    }

    /** 切换根层可见性：隐藏 = 渲染跳过 + 画布不可点选，一步历史 */
    function toggleVisibility(row: FlatRow): void {
        editor.toggleLayerVisibility(row.node.path)
    }

    /**
     * 切换根层锁定：整子树退出画布命中面 + 误操作防护，渲染产物不变（锁定 ≠
     * 隐藏——照常渲染输出）；不进历史（会话级 ui 态）。
     */
    function toggleLock(row: FlatRow): void {
        editor.toggleLayerLock(row.node.path)
    }

    // ---- 拖放重排（根层/行/格三套落点，坐标折算与同步全在内核） ----

    type DragSource =
        | { kind: 'root'; from: number }
        | { kind: 'row'; from: number; tablePath: LayerPath; rowPath: LayerPath }
        | { kind: 'cell'; from: number; cellPath: LayerPath }

    /** 拖放会话态住组件（ref：事件流中间态不驱动渲染） */
    const dragSourceRef = useRef<DragSource | null>(null)
    const [dropHint, setDropHint] = useState<{ key: string; edge: 'before' | 'after' } | null>(null)

    /**
     * 同类才可落：根层 ↔ 根层；行 ↔ 任意表的行节点（跨表内核分流；行模板节点不是
     * row 角色，天然不在落点集）；格落点按模板归属裁剪——模板格只接受同一模板行
     * 内的格（跨容器对模板态不可达，内核原语 no-op），V1 格与模板格互不落。
     */
    function canDrop(row: FlatRow): boolean {
        const source = dragSourceRef.current
        if (source === null) return false
        if (source.kind === 'root') return row.node.role === 'root'
        if (source.kind === 'row') return row.node.role === 'row'
        if (row.node.role !== 'cell') return false
        const sourceInTemplate = isTemplateSubtreePath(source.cellPath)
        if (sourceInTemplate !== row.inTemplate) return false
        if (sourceInTemplate) {
            return pathsEqual(source.cellPath.slice(0, -2), row.node.path.slice(0, -2))
        }
        return true
    }

    /** 把手行判定：仅根层有把手、仅根层从把手发起拖拽（行/格不加把手） */
    function isRootRow(row: FlatRow): boolean {
        return row.node.role === 'root'
    }

    function onHandleDragStart(row: FlatRow, event: ReactDragEvent): void {
        if (row.draggable === false) return
        dragSourceRef.current =
            row.node.role === 'root'
                ? { kind: 'root', from: row.indexInGroup }
                : row.node.role === 'row'
                    ? { kind: 'row', from: row.indexInGroup, tablePath: row.tablePath ?? [], rowPath: row.node.path }
                    : { kind: 'cell', from: row.indexInGroup, cellPath: row.node.path }
        // Firefox 需要 setData 才会启动拖拽；其余环境无副作用
        event.dataTransfer?.setData('text/plain', row.key)
        if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.effectAllowed = 'move'
    }

    /** 行元素上的 dragstart：根层不发起（发起区域仅把手），行/格保持整行拖拽。
     *  把手的 dragstart 也经冒泡穿过这里——root 守卫使其空转，不会二次置源 */
    function onRowDragStart(row: FlatRow, event: ReactDragEvent): void {
        if (isRootRow(row)) return
        onHandleDragStart(row, event)
    }

    /** 行元素的 draggable 属性：根层收敛到把手（整行禁拖，undefined = 摘除属性）；
     *  行/格保持整行可拖；内容行本就不可拖 */
    function rowDraggableAttr(row: FlatRow): boolean | undefined {
        if (isRootRow(row)) return undefined
        return row.draggable === true || undefined
    }

    function onDragOver(row: FlatRow, event: ReactDragEvent): void {
        if (canDrop(row) === false) return
        const el = event.currentTarget
        if (!(el instanceof HTMLElement)) return
        const rect = el.getBoundingClientRect()
        // 落点用 clientY − 行顶：offsetY 相对 event.target（行内子元素），与
        // currentTarget 的行盒参照系错位，指针压在 label 上时判定会漂移
        const upper = isUpperHalf(event.clientY - rect.top, rect.height)
        event.preventDefault()
        setDropHint({ key: row.key, edge: upper ? 'before' : 'after' })
    }

    function onDrop(row: FlatRow, event: ReactDragEvent): void {
        if (canDrop(row) === false) return
        // 落点以 dragover 写入的 dropHint 为准（hint 与当前行不一致 = 悬空落点，拒
        // 绝）；不在 drop 里重算 offsetY——drop 事件的合成场景（jsdom）拿不到可靠坐标
        const hint = dropHint
        const source = dragSourceRef.current
        if (source === null || hint === null || hint.key !== row.key) return
        event.preventDefault()
        // insert-before 上半落当前序号、下半 +1（内核对原位/相邻落点自动空转）
        const to = hint.edge === 'before' ? row.indexInGroup : row.indexInGroup + 1
        if (source.kind === 'root') {
            editor.moveRootLayer(source.from, to)
        } else if (source.kind === 'row') {
            const sameTable = row.tablePath !== null && row.tablePath.join('.') === source.tablePath.join('.')
            if (sameTable) editor.moveTableRow(source.tablePath, source.from, to)
            else editor.moveTableRowToTable(source.rowPath, row.tablePath ?? [], to)
        } else {
            // 目标行路径 = 格节点路径去掉尾段 (cells, index)；同行重排/跨行移动内核分流
            editor.moveTableCellToRow(source.cellPath, row.node.path.slice(0, -2) as LayerPath, to)
        }
        dragSourceRef.current = null
        setDropHint(null)
    }

    function onDragEnd(): void {
        dragSourceRef.current = null
        setDropHint(null)
    }

    function isSelected(row: FlatRow): boolean {
        return pathsEqual(panel.selection, row.node.path)
    }

    function isHovered(row: FlatRow): boolean {
        return pathsEqual(panel.hovered, row.node.path)
    }

    // ---- 行内重命名（仅根层；会话与提交漏斗都在内核 ui 分支） ----

    /** 重命名输入框的草稿文本（住组件，提交才落内核——逐键不入历史） */
    const [renameDraft, setRenameDraft] = useState('')

    /**
     * 会话开启时的草稿基线（开启时点的显示标签）：提交值与基线一致 = 未改名，
     * 退化为取消语义（不落 name 键、不进历史）——未命名层草稿初值是派生标签，
     * 直接回车不得把派生标签固化为 name（用户重命名才落键）。
     */
    const renameBaselineRef = useRef<string | null>(null)

    /** 行内输入框元素记录（ref；聚焦走 renaming 的 effect，见下） */
    const renameInputRef = useRef<HTMLInputElement | null>(null)

    function isRenaming(row: FlatRow): boolean {
        return pathsEqual(panel.renaming, row.node.path)
    }

    function startRename(row: FlatRow): void {
        if (isRootRow(row) === false) return
        editor.beginRename(row.node.path)
    }

    /** 提交（Enter/失焦共用）：trim 后空串 = 回退派生标签的缺省态；与基线一致 = 未改名取消 */
    function commitRename(): void {
        const value = renameDraft.trim()
        const baseline = renameBaselineRef.current
        if (baseline !== null && value === baseline.trim()) {
            editor.cancelRename()
            return
        }
        editor.commitRename(value)
    }

    function cancelRename(): void {
        editor.cancelRename()
    }

    /**
     * 会话入口统一初始化（vue 版 watch + nextTick 聚焦模式的 effect 对位）：
     * 草稿初值 = 当前显示标签（未命名即派生标签，全选后首键即替换）——双击/铅笔/
     * F2 三入口与外部直接 beginRename 都收敛到这一处；非根层路径不会被内核接受，
     * 找不到行时草稿置空兜底。聚焦延到元素插入后（focus 静默无效守卫同款）；
     * preventScroll 防长列表定位拽动面板。
     */
    useEffect(() => {
        const path = panel.renaming
        if (path === null) {
            renameBaselineRef.current = null
            return
        }
        const row = flatRows.find((candidate) => pathsEqual(candidate.node.path, path))
        const draft = row?.label ?? ''
        setRenameDraft(draft)
        renameBaselineRef.current = draft
        const el = renameInputRef.current
        if (el !== null) {
            el.focus({ preventScroll: true })
            el.select()
        }
    }, [panel.renaming, flatRows])

    return (
        <aside className="cn-props flex w-[232px] shrink-0 flex-col overflow-y-auto rounded-xl border border-cn-line bg-cn-bg text-cn-fg shadow-(--cn-shadow-md)">
            <header className="sticky top-0 z-10 flex items-center justify-between border-b border-cn-line bg-cn-bg-elevated/95 px-3.5 py-2.5">
                {/* 无 backdrop-blur：下拉底座弹层 fixed 定位的前提是祖先无 filter/
                    transform/backdrop-filter（劫持包含块 → 弹层错位 + 被 aside 裁切）；
                    header bg 95% 不透明，blur 本就不可见 */}
                <span className="text-[12px] font-medium tracking-wide text-cn-fg/90">图层</span>
                <div className="flex items-center gap-1">
                    {/* 新增菜单走 DropdownMenu 底座：trigger render-prop 自绘＋方钮
                        （观感沿旧钮），body render-prop 承载 rowsPath 表单（模板表项
                        keepsOpen 交换出表单体，表单留场菜单内）。aside 是 overflow
                        滚动容器——底座弹层 fixed 定位天然逃出裁切 */}
                    <DropdownMenu
                        label="新增图层"
                        items={addMenuItems}
                        onClosed={onAddMenuClosed}
                        trigger={(slot) => (
                            <button
                                ref={(el) => {
                                    slot.triggerRef(el)
                                }}
                                type="button"
                                data-add-menu=""
                                aria-expanded={slot.open}
                                aria-haspopup="menu"
                                title="新增图层"
                                className="flex size-6 items-center justify-center rounded border border-cn-field-line bg-cn-field text-[13px] leading-none text-cn-fg/80 hover:border-cn-accent/40 hover:text-cn-accent"
                                onClick={() => slot.toggle()}
                                onKeyDown={(event) => slot.onKeydown(event)}
                            >
                                +
                            </button>
                        )}
                        body={(slot) =>
                            templateFormOpen ? (
                                // 共享 rowsPath 表单：确认 = 武装 + 关菜单 + 瞬时提示；
                                // 取消/Esc 关表单不武装。条件渲染挂载——草稿/错误态随
                                // 实例收挂即弃，菜单每次打开都是干净的表单态
                                <TemplateTableForm
                                    editor={editor}
                                    onConfirm={(rowsPath) => onTemplateFormConfirm(rowsPath, slot.closeMenu)}
                                    onCancel={() => onTemplateFormCancel(slot.closeMenu)}
                                />
                            ) : null
                        }
                    />
                </div>
            </header>

            {hasLayers === false && (
                <p className="mx-3.5 my-4 rounded-lg border border-dashed border-cn-line px-3 py-6 text-center text-[11px] leading-5 text-cn-muted">
                    画布还没有图层，用上方按钮新增
                </p>
            )}

            <ul className="cn-layers__tree flex flex-col gap-0.5 px-1.5 py-1" onDragEnd={onDragEnd}>
                {flatRows.map((row) => (
                    <li
                        key={row.key}
                        data-key={row.key}
                        draggable={rowDraggableAttr(row)}
                        className={
                            [
                                'cn-layers__row group flex cursor-default select-none items-center gap-1 py-1 pr-1 text-[12px]',
                                isSelected(row) ? 'cn-layers__row--selected' : '',
                                isHovered(row) && isSelected(row) === false ? 'cn-layers__row--hovered' : '',
                                isRootRow(row) && row.node.visible === false ? 'cn-layers__row--hidden' : '',
                                row.inTemplate ? 'cn-layers__row--template' : '',
                                row.draggable && isRootRow(row) === false ? 'cursor-grab' : '',
                                dropHint?.key === row.key && dropHint?.edge === 'before' ? 'cn-layers__row--drop-before' : '',
                                dropHint?.key === row.key && dropHint?.edge === 'after' ? 'cn-layers__row--drop-after' : '',
                            ]
                                .filter((cls) => cls !== '')
                                .join(' ')
                        }
                        style={{ paddingLeft: `${4 + row.indentLevel * 14}px` }}
                        onClick={() => select(row)}
                        onMouseEnter={() => hover(row)}
                        onMouseLeave={() => hover(null)}
                        onDragStart={(event) => onRowDragStart(row, event)}
                        onDragOver={(event) => onDragOver(row, event)}
                        onDrop={(event) => onDrop(row, event)}
                    >
                        {isRootRow(row) && (
                            <span
                                data-drag-handle=""
                                draggable
                                title="拖动排序"
                                className="cn-layers__handle shrink-0"
                                onDragStart={(event) => onHandleDragStart(row, event)}
                            >
                                <PanelIcon icon={GripVertical} size={12} strokeWidth={2.5} />
                            </span>
                        )}
                        {/* 表达式前置：只读内核投影字段（零计算），拖柄与标签之间行内
                            显示；空串不渲染任何元素，样式走 theme.css 令牌 */}
                        {row.node.expressionPrefix !== '' && (
                            <span className="cn-layers__prefix" title={row.node.expressionPrefix}>
                                {row.node.expressionPrefix}
                            </span>
                        )}
                        {isRenaming(row) ? (
                            <input
                                ref={renameInputRef}
                                value={renameDraft}
                                data-rename-input=""
                                aria-label="图层重命名"
                                className="cn-layers__rename-input min-w-0 flex-1"
                                onClick={(event) => event.stopPropagation()}
                                onDoubleClick={(event) => event.stopPropagation()}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault()
                                        commitRename()
                                    } else if (event.key === 'Escape') {
                                        event.preventDefault()
                                        cancelRename()
                                    }
                                }}
                                onChange={(event) => setRenameDraft(event.target.value)}
                                onBlur={commitRename}
                            />
                        ) : (
                            <span
                                className="cn-layers__label min-w-0 flex-1 truncate font-mono text-[11px] leading-4"
                                onDoubleClick={() => startRename(row)}
                            >
                                {row.label}
                            </span>
                        )}
                        {/* 行内动作钮悬停提示（Tooltip 包裹）；wrapper 镜像键本体的
                            hover 门控：hidden/flex 用 important 变体——Tailwind v4
                            工具类在 @layer utilities，压不过组件缺省，普通变体改不动
                            wrapper 显隐会留 0 宽占位多出 gap 空隙 */}
                        {isRootRow(row) && (
                            <Tooltip
                                label={row.node.visible ? '隐藏图层（最终输出不含该层）' : '显示图层'}
                                className={row.node.visible ? 'shrink-0 hidden! group-hover:flex!' : 'shrink-0 flex!'}
                            >
                                <button
                                    type="button"
                                    data-visibility=""
                                    className="cn-layers__eye size-5 shrink-0 items-center justify-center rounded text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent"
                                    aria-pressed={row.node.visible === false}
                                    onClick={(event) => {
                                        event.stopPropagation()
                                        toggleVisibility(row)
                                    }}
                                >
                                    <PanelIcon icon={row.node.visible ? Eye : EyeOff} size={11} strokeWidth={2} />
                                </button>
                            </Tooltip>
                        )}
                        {isRootRow(row) && (
                            /* 锁定钮：眼睛同款 hover 门控，锁定态常显闭锁；锁定行不加
                               透明度类——锁定 ≠ 隐藏；Tooltip label 随锁定态切换 */
                            <Tooltip
                                label={row.node.locked ? LOCK_HINT : '锁定图层（画布不可点选/拖动/删除，渲染照常）'}
                                className={row.node.locked ? 'shrink-0 flex!' : 'shrink-0 hidden! group-hover:flex!'}
                            >
                                <button
                                    type="button"
                                    data-lock=""
                                    className="cn-layers__lock size-5 shrink-0 items-center justify-center rounded text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent"
                                    aria-pressed={row.node.locked}
                                    onClick={(event) => {
                                        event.stopPropagation()
                                        toggleLock(row)
                                    }}
                                >
                                    <PanelIcon icon={row.node.locked ? Lock : LockOpen} size={11} strokeWidth={2} />
                                </button>
                            </Tooltip>
                        )}
                        {isRootRow(row) && (
                            <Tooltip label="重命名（双击名称或 F2）" className="hidden! group-hover:flex! shrink-0">
                                <button
                                    type="button"
                                    data-rename=""
                                    className="cn-layers__delete hidden size-5 shrink-0 items-center justify-center rounded text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent group-hover:flex"
                                    onClick={(event) => {
                                        event.stopPropagation()
                                        startRename(row)
                                    }}
                                >
                                    <PanelIcon icon={Pencil} size={11} strokeWidth={2} />
                                </button>
                            </Tooltip>
                        )}
                        {row.node.role === 'root' && row.node.type === 'TableLayer' && (
                            <button
                                type="button"
                                data-add-row=""
                                className="cn-layers__delete hidden size-5 shrink-0 items-center justify-center rounded text-[10px] leading-none text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent group-hover:flex disabled:cursor-not-allowed disabled:text-cn-muted/50 disabled:hover:bg-transparent"
                                disabled={row.node.templated === true}
                                title={row.node.templated === true ? '模板态不可加行——行由数据展开' : '加行（缺省行 + 缺省格与文本，行宽=表宽）'}
                                onClick={(event) => {
                                    event.stopPropagation()
                                    addRow(row)
                                }}
                            >
                                +行
                            </button>
                        )}
                        {row.node.role === 'row' && (
                            <button
                                type="button"
                                data-add-cell=""
                                className="cn-layers__delete hidden size-5 shrink-0 items-center justify-center rounded text-[10px] leading-none text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent group-hover:flex"
                                title="加格（缺省格 + 文本内容，行高取最高格）"
                                onClick={(event) => {
                                    event.stopPropagation()
                                    addCell(row)
                                }}
                            >
                                +格
                            </button>
                        )}
                        {row.node.role === 'templateRow' && (
                            <button
                                type="button"
                                data-add-template-cell=""
                                className="cn-layers__delete hidden size-5 shrink-0 items-center justify-center rounded text-[10px] leading-none text-cn-muted hover:bg-cn-accent/15 hover:text-cn-accent group-hover:flex"
                                title="加格（缺省格 + 文本内容，零高度耦合——行高由数据展开定稿）"
                                onClick={(event) => {
                                    event.stopPropagation()
                                    addTemplateCell(row)
                                }}
                            >
                                +格
                            </button>
                        )}
                        {/* 删除钮：模板替身与锁定子树（root 携 locked 即整棵子树）置灰
                            ——内核 deleteLayer 空转为权威，UI 呈现一致 */}
                        <button
                            type="button"
                            className="cn-layers__delete hidden size-5 shrink-0 items-center justify-center rounded text-[10px] leading-none text-cn-muted hover:bg-cn-danger/15 hover:text-cn-danger group-hover:flex disabled:cursor-not-allowed disabled:text-cn-muted/50 disabled:hover:bg-transparent disabled:hover:text-cn-muted/50"
                            disabled={row.node.role === 'templateRow' || row.node.locked}
                            title={
                                row.node.role === 'templateRow'
                                    ? '行模板由表持有——转换回普通表请用 V2 转换入口'
                                    : row.node.locked === true
                                        ? LOCKED_DELETE_HINT
                                        : '删除（含子层）'
                            }
                            onClick={(event) => {
                                event.stopPropagation()
                                remove(row)
                            }}
                        >
                            ✕
                        </button>
                    </li>
                ))}
            </ul>
        </aside>
    )
}
