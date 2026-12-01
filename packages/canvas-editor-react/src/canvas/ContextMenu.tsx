/**
 * ContextMenu：最小右键菜单（工票 20261201-fee5，vue 包 canvas/ContextMenu.vue
 * 同源镜像；工单 14；显示/隐藏项 layer-panel-ux 工单 10；样式复制/粘贴 style-paste
 * 工单 02；转为画布背景 canvas-background 工单 05；转为模板表与 rowsPath 点选器
 * rows-path-picker 工单 04；锁定置灰 layer-lock 工单 02）。
 *
 * - 渲染在 CanvasSurface 宿主内（与两层 canvas 同一定位上下文）；openAt 用
 *   **视口坐标**（表面本地 css 像素）定位——菜单是屏幕空间弹出层，定位换算只在
 *   打开时发生一次，pan/zoom 不跟随；越界钳位（打开后量实际尺寸）保证画布边缘
 *   完整可见；
 * - 动作全部经内核 action（toggleLayerVisibility/duplicateSelection/copyStyle/
 *   pasteStyle/bringForward/sendBackward/bringToFront/sendToBack/deleteLayer/
 *   convertSelectionToBackground/convertTableToTemplate/convertTableToRows），
 *   组件零文档写语义；可用态按选中路径裁剪（内核语义，v1 单选）：显示/隐藏 =
 *   根层选择；删除 = 有选择（锁定子树/行模板替身置灰 + title）；副本 = 可复制；
 *   样式复制/粘贴 = 内核只读查询口同门（canCopyStyle/canPasteStyle，selection 作
 *   响应锚 + open 依赖强制重算）；前移一层/后移一层与置顶/置底 = 根层选择（边界
 *   不置灰——内核空转为权威）；
 * - 转为画布背景：图片根层选择时出现，门态 = 内核 baseImageConversionBlock 查询
 *   口（置灰 title 分轨同门）；
 * - 转为模板表（rowsPath mode 级联点选器）：入口以数据源声明为门（D1——未绑
 *   schema 整项置灰 + title）；确认钮禁用至选中数组，确认 → convertTableToTemplate；
 * - 关闭时机：执行任一动作、画布 pointerdown（表面组件转发 close）、Escape（表面
 *   组件转发）。菜单根拦 pointerdown 冒泡（点菜单项不触发画布点选）与 contextmenu
 *   （菜单上右键不换目标重开）。
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'

import {
    isRootLayerPath,
    rootLayerOf,
    type BaseImageConversionBlock,
    type EditorSession,
    type LayerPath,
} from '@hankchen/canvas-editor'

import { useSelection } from '../shared/useSelection'
import { detectShortcutPlatform, shortcutActionLabel } from '../shared/shortcutsHelp'
import { useDataSourceSchema, DATA_SOURCE_GATE_HINT } from '../shared/useDataSourceSchema'
import { rowsPathPickerSource } from '../shared/rowsPathPickerSource'
import { ExpressionPathPicker } from '../shared/ExpressionPathPicker'
import './contextMenu.css'

export interface ContextMenuHandle {
    /** 打开菜单（视口坐标，表面本地 css 像素）；打开后按实际尺寸钳位进宿主边界 */
    openAt(x: number, y: number): void
    /** 关闭（画布 pointerdown / Escape 转发路径） */
    close(): void
}

export interface ContextMenuProps {
    editor: EditorSession
    /** 表面组件持有的开合 handle（React 19 ref 即 prop） */
    ref?: Ref<ContextMenuHandle>
}

interface MenuItem {
    key:
        | 'visibility'
        | 'duplicate'
        | 'copy-style'
        | 'paste-style'
        | 'forward'
        | 'backward'
        | 'front'
        | 'back'
        | 'to-background'
        | 'to-template'
        | 'to-rows'
        | 'delete'
    label: string
    enabled: boolean
    /** 禁用/说明文案（置灰 + title 统一先例） */
    title?: string
    /** 执行后保持菜单开（转为模板表切表单视图用） */
    keepsOpen?: boolean
    run: () => void
}

export function ContextMenu({ editor, ref }: ContextMenuProps): ReactNode {
    const rootRef = useRef<HTMLDivElement | null>(null)
    const [open, setOpen] = useState(false)
    const [position, setPosition] = useState({ x: 0, y: 0 })

    // 键位提示按宿主平台渲染两形态（⌥⌘C 或 Ctrl+Alt+C 等）：直查注册表，文案不另抄
    // 键位；平台不会话中变更，挂载时求值一次
    const shortcutPlatform = detectShortcutPlatform()
    const copyStyleHint = `先 ${shortcutActionLabel('copyStyle', shortcutPlatform)} 复制样式`
    const lockedHint = `图层已锁定（${shortcutActionLabel('toggleLayerLock', shortcutPlatform)} 解锁后可删除）`

    const selection = useSelection(editor)
    const selectionRef = useRef(selection)
    selectionRef.current = selection

    // ---- 内核只读查询面的响应锚 ----

    const subscribeDoc = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'doc') onStoreChange()
            }),
        [editor],
    )
    // doc 通知驱动重渲染：选中根层可见态/模板态等文档派生读数随文档现算
    useSyncExternalStore(subscribeDoc, () => {
        // 快照须引用稳定：文档对象引用（immer 冻结，变更换引用）
        return editor.store.doc
    })
    // open 依赖使菜单每次打开强制重算（⌥⌘C 后同层重开、槽已变而选择未变的兜底）
    // ——open 是 state，重渲染即重算下方全部派生读数
    void open

    const isRoot = selection !== null && isRootLayerPath(selection)
    const canDuplicate = selection !== null && editor.canCopySelection

    // 样式复制/粘贴可用态：内核只读查询口同门。样式槽是会话私有态——内核不进
    // store、不发变更事件（剪贴板态不是文档态），getter 读取无响应式足迹
    const canCopyStyle = selection !== null && editor.canCopyStyle
    const canPasteStyle = selection !== null && editor.canPasteStyle

    /** 选中根层的当前可见态（只读解析，标签翻转用；非根/无选择按可见兜底） */
    const selectedRootVisible = ((): boolean => {
        const path = selection
        const doc = editor.store.doc
        if (!path || !doc || !isRootLayerPath(path)) return true
        return rootLayerOf(doc, path)?.visible ?? true
    })()

    /**
     * 选中路径所属的根层（任意深度解析）：画布右键按命中重选（点表体选中的是格），
     * 转换项按「所属表」判定——格/行上右键 = 转换它所在的表；隐藏/置顶等其余项
     * 维持根层语义不变。
     */
    const selectedRootLayer = ((): ReturnType<typeof rootLayerOf> => {
        const path = selection
        const doc = editor.store.doc
        if (!path || !doc) return null
        return rootLayerOf(doc, path)
    })()

    /** 转换目标的表根路径：选中路径的第 2 段即根层下标（转换 action 吃表路径） */
    function selectionTablePath(): LayerPath | null {
        const path = selection
        if (!path || typeof path[1] !== 'number') return null
        return ['layers', path[1]]
    }

    const isTemplateTableSelection = selectedRootLayer?.type === 'TableLayer' && selectedRootLayer.template !== null

    /** 行模板替身选中（替身路径收尾段）：删除项置灰 */
    const isTemplateRowSelection = selection?.[selection.length - 1] === 'template'

    /** 选中路径落在锁定子树（内核谓词读取口一次求值）：删除项置灰 */
    const lockedSelection = selection !== null && editor.isLocked(selection)

    /** 转换可用态：末行存在且非空——空表/空末行置灰 + title 说明 */
    const canConvertToTemplate = ((): boolean => {
        const layer = selectedRootLayer
        if (!layer || layer.type !== 'TableLayer' || layer.template !== null) return false
        const last = layer.rows[layer.rows.length - 1]
        return last !== undefined && last.cells.length > 0
    })()

    // ---- 转为画布背景的门态：内核查询口唯一权威 ----

    /** 底图转换阻塞原因：仅图片根层选择时查询（其余类型整项不出现）；null = 可转换 */
    const conversionBlock: BaseImageConversionBlock | null =
        selection !== null && selectedRootLayer?.type === 'ImageLayer'
            ? editor.baseImageConversionBlock(selection)
            : null

    /** 转换项 title（置灰 + title 统一先例）：阻塞原因分轨，可用态无 title */
    const toBackgroundTitle = ((): string | undefined => {
        switch (conversionBlock) {
            case 'not-head-root':
                return '仅数组头的垫底图片图层可转换'
            case 'not-image':
                return '仅图片图层可转换'
            case 'not-covering':
                return '仅覆盖整个画布的垫底图片图层可转换'
            case 'hidden':
                return '隐藏图层不可转换——先恢复显示再转换'
            case 'expression-marked':
                return '表达式驱动的底图不转换——背景是静态声明，标记保留在图层上'
            case 'no-image-src':
                return '该图层无图片引用——纯色底请在画布属性面板设置背景色'
            case 'locked':
                return '图层已锁定——解锁后可转换'
            default:
                return undefined
        }
    })()

    // ---- 转为模板表的门态与轻表单点选源 ----

    /** schema 声明切片桥（shared 域）：转换项门态（D1）与轻表单候选源同源 */
    const dataSourceSchema = useDataSourceSchema(editor)

    /** 轻表单候选源：恒根起点直连（转换恒落根层表，不经起点判别件），D5 剪枝候选 */
    const convertPickerSource = rowsPathPickerSource(dataSourceSchema)

    const convertHint = ((): string => {
        const layer = selectedRootLayer
        if (!layer || layer.type !== 'TableLayer') return ''
        return `模板取自末行，其余 ${Math.max(layer.rows.length - 1, 0)} 行将移除（可撤销）`
    })()

    /** 转换项 title（「置灰 + title」统一先例）：门态（D1）压过可用态说明 */
    const toTemplateTitle = ((): string => {
        if (dataSourceSchema === null) return DATA_SOURCE_GATE_HINT
        if (canConvertToTemplate) return convertHint
        const layer = selectedRootLayer
        return layer !== null && layer.type === 'TableLayer' && layer.rows.length === 0
            ? '空表无可转换行'
            : '末行为空——先为末行加格'
    })()

    // ---- 转为模板表的轻表单态：确认与 rowsPath 点选一个交互点 ----

    const [convertFormOpen, setConvertFormOpen] = useState(false)
    /** 点选值（'' = 未选）：确认钮禁用至选中数组（D3 必填语义替代空串拦截） */
    const [convertRowsPath, setConvertRowsPath] = useState('')

    function openConvertForm(): void {
        setConvertFormOpen(true)
        setConvertRowsPath('')
    }

    function confirmConvert(): void {
        const tablePath = selectionTablePath()
        // 死端防御（确认钮 disabled 同语义）：无表路径/未选不转换
        if (!tablePath || convertRowsPath === '') return
        editor.convertTableToTemplate(tablePath, convertRowsPath)
        close()
    }

    const items: MenuItem[] = [
        {
            key: 'visibility',
            label: selectedRootVisible ? '隐藏' : '显示',
            enabled: isRoot,
            title: isRoot ? undefined : '显示/隐藏仅作用于根图层',
            run: () => {
                const path = selectionRef.current
                if (path) editor.toggleLayerVisibility(path)
            },
        },
        {
            key: 'duplicate',
            label: '创建副本',
            enabled: canDuplicate,
            title: canDuplicate ? undefined : '行/格/行模板是容器内结构，不可复制',
            run: () => editor.duplicateSelection(),
        },
        {
            key: 'copy-style',
            label: '复制样式',
            enabled: canCopyStyle,
            title: !canCopyStyle && isTemplateRowSelection ? '行模板替身无样式可复制' : undefined,
            run: () => {
                const path = selectionRef.current
                if (path) editor.copyStyle(path)
            },
        },
        {
            key: 'paste-style',
            label: '粘贴样式',
            enabled: canPasteStyle,
            title: canPasteStyle ? undefined : copyStyleHint,
            run: () => {
                const path = selectionRef.current
                if (path) editor.pasteStyle(path)
            },
        },
        {
            key: 'forward',
            label: '前移一层',
            enabled: isRoot,
            title: isRoot ? undefined : '前移/后移仅对根图层生效',
            run: () => editor.bringForward(),
        },
        {
            key: 'backward',
            label: '后移一层',
            enabled: isRoot,
            title: isRoot ? undefined : '前移/后移仅对根图层生效',
            run: () => editor.sendBackward(),
        },
        {
            key: 'front',
            label: '置顶',
            enabled: isRoot,
            title: isRoot ? undefined : '置顶/置底仅对根图层生效',
            run: () => editor.bringToFront(),
        },
        {
            key: 'back',
            label: '置底',
            enabled: isRoot,
            title: isRoot ? undefined : '置顶/置底仅对根图层生效',
            run: () => editor.sendToBack(),
        },
        // 转为画布背景：图片根层选择时出现（其余类型不出现，同转换项显隐先例），
        // 内核查询口 null 才可用
        ...(selectedRootLayer?.type === 'ImageLayer'
            ? [
                  {
                      key: 'to-background',
                      label: '转为画布背景',
                      enabled: conversionBlock === null,
                      title: toBackgroundTitle,
                      run: () => editor.convertSelectionToBackground(),
                  } satisfies MenuItem,
              ]
            : []),
        // 转换项：状态互斥动作用显隐不是禁用——模板态显示「转回」，V1 表显示
        // 「转为…」，其余类型不出现
        ...(isTemplateTableSelection
            ? [
                  {
                      key: 'to-rows',
                      label: '转回普通表',
                      enabled: true,
                      title: '行模板实例化为单行，恢复普通表格编辑',
                      run: () => {
                          const tablePath = selectionTablePath()
                          if (tablePath) editor.convertTableToRows(tablePath)
                      },
                  } satisfies MenuItem,
              ]
            : selectedRootLayer?.type === 'TableLayer'
              ? [
                    {
                        key: 'to-template',
                        label: '转为模板表…',
                        // 声明为门（D1）：未绑 schema 整项置灰不可发起；title 分轨见
                        // toTemplateTitle
                        enabled: dataSourceSchema !== null && canConvertToTemplate,
                        title: toTemplateTitle,
                        keepsOpen: true,
                        run: () => openConvertForm(),
                    } satisfies MenuItem,
                ]
              : []),
        {
            key: 'delete',
            label: '删除',
            // 锁定子树置灰：内核 deleteLayer 空转为权威（画布右键经命中面天然够不到
            // 锁定层——本项兜住面板选中后重开的菜单）
            enabled: selection !== null && !isTemplateRowSelection && !lockedSelection,
            title: isTemplateRowSelection
                ? '行模板由表持有——转换回普通表请用 V2 转换入口'
                : lockedSelection
                  ? lockedHint
                  : undefined,
            run: () => {
                const path = selectionRef.current
                if (path) editor.deleteLayer(path)
            },
        },
    ]

    const close = useCallback((): void => {
        setOpen(false)
        setConvertFormOpen(false)
        setConvertRowsPath('')
    }, [])

    /**
     * 菜单根拦截 pointerdown 冒泡（vue 版 @pointerdown.stop 同语义）：必须挂原生
     * 监听，不能用 React 合成 onPointerDown——合成事件在根容器委托，回调执行时
     * 宿主 .cn-surface 的原生 pointerdown 监听已先行跑完（收菜单 + 对菜单项下方
     * 的画布点做点选/取消选中），菜单项 onClick 永远等不到（按钮已随收挂卸除）。
     * 原生 stop 在菜单元素上截断冒泡，宿主监听不再收到菜单内点按。
     */
    useEffect(() => {
        const el = rootRef.current
        if (!open || el === null) return
        const stopPointerDown = (event: PointerEvent): void => event.stopPropagation()
        el.addEventListener('pointerdown', stopPointerDown)
        return () => el.removeEventListener('pointerdown', stopPointerDown)
    }, [open])

    function run(item: MenuItem): void {
        item.run()
        // 转为模板表不关菜单——切换到轻表单视图
        if (item.keepsOpen === true) return
        close()
    }

    /** 打开菜单（视口坐标）；打开后按实际尺寸钳位进宿主边界（layout effect 补量） */
    const openAt = useCallback((x: number, y: number): void => {
        setPosition({ x, y })
        setOpen(true)
    }, [])

    // 越界钳位：菜单真实尺寸渲染后量到再收口（jsdom 零尺寸按「放得下」处理只钳
    // 下限，与 vue 版 nextTick 补钳同语义）
    const openRef = useRef(open)
    openRef.current = open
    useEffect(() => {
        if (!open) return
        const el = rootRef.current
        const host = el?.parentElement
        if (!el || !host) return
        const rect = el.getBoundingClientRect()
        const maxX = host.clientWidth - rect.width - 2
        const maxY = host.clientHeight - rect.height - 2
        setPosition((current) => ({
            x: Math.max(2, Math.min(current.x, maxX)),
            y: Math.max(2, Math.min(current.y, maxY)),
        }))
    }, [open, position.x, position.y])

    useImperativeHandle(ref, () => ({ openAt, close }))

    if (!open) return null

    return (
        <div
            ref={rootRef}
            className="cn-context-menu"
            role="menu"
            aria-label="图层操作菜单"
            style={{ left: `${position.x}px`, top: `${position.y}px` }}
            onContextMenu={(event) => event.preventDefault()}
        >
            {/* 转为模板表的轻表单视图：说明行 + rowsPath mode 级联点选器 + 确认/取消 */}
            {convertFormOpen ? (
                <div className="cn-context-menu__form">
                    <p className="cn-context-menu__hint">{convertHint}</p>
                    <ExpressionPathPicker
                        modelValue={convertRowsPath}
                        source={convertPickerSource}
                        mode="rowsPath"
                        ariaLabel="取行路径"
                        placeholder="未选择行路径"
                        onPick={setConvertRowsPath}
                    />
                    <div className="cn-context-menu__form-actions">
                        <button
                            type="button"
                            className="cn-context-menu__item cn-context-menu__item--confirm"
                            disabled={convertRowsPath === ''}
                            onClick={confirmConvert}
                        >
                            确认转换
                        </button>
                        <button type="button" className="cn-context-menu__item" onClick={close}>
                            取消
                        </button>
                    </div>
                </div>
            ) : (
                items.map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        className={`cn-context-menu__item cn-context-menu__item--${item.key}`}
                        disabled={!item.enabled}
                        title={item.title}
                        onClick={() => run(item)}
                    >
                        {item.label}
                    </button>
                ))
            )}
        </div>
    )
}
