/**
 * ExpressionPathPicker：资源表达式级联路径选择器（vue 包 shared/
 * ExpressionPathPicker.vue 同源镜像；ADR 0020）——资源内容字段的作者面 =
 * 纯菜单点选（不设手输缝，菜单点选是唯一写入口）。
 *
 * - 契约：modelValue 直接绑**裸点路径**（`{{}}` 拆装归字段控件壳，见
 *   resourceTemplate.ts）；onPick = 点选提交（vue 版 update:modelValue + change
 *   同发的 React 收口，接线字段控件映射回 input+change 双事件——与手工输入同
 *   路的 live/收口语义归面板 commit 合步）；`source` 即面板同款 CompletionSource
 *   （逐层 `source(已积累路径)` 取候选，`.` 尾点下钻同款调用）；候选按
 *   kind === 'path' 过滤（pathPickerModel——函数桶不进选择器面）。
 * - 终点形态分叉：mode 缺省 'resource' = 叶子终点（探层推断下钻/提交）；
 *   'rowsPath' = 数组终点（仅数组可激活提交、对象只可下钻，判定矩阵归
 *   pathPickerModel；数组徽标「行数组」；空层提示「声明中未发现行数组，请检查
 *   数据源绑定」）。级联壳/键盘导航/浮层定位两 mode 全共享。
 * - 呈现：只读展示框（modelValue 原文回显，存量违例原样透传展示）+ 级联菜单
 *   钮。菜单为单面板逐层下钻（层级栈 + 返回行），object 节点点选下钻，叶子
 *   点选提交（onPick，壳层包壳走既有 commit 管线）。
 * - 面包屑前缀：非根层行在段名前弱化显示已积累路径，根层行不渲染前缀维持纯
 *   段名——前缀派生/分隔符常量语义见 pathPickerModel 模块头。
 * - `source === null`（未绑 schema，引用以声明为门）：不渲染菜单入口，组件
 *   整体只读回显；disabled 同款（会话内容锁定面）。
 * - 浮层 portal 到 body + fixed 定位（躲面板 overflow 裁剪），锚点 = 组件根
 *   盒（按钮所在框），落点经 placePopupInViewport；scroll/resize 随动，首帧
 *   量不到尺寸延一拍补量（layout effect）。
 * - 收起：Esc（回焦触发钮）/点外（window pointerdown，容器含浮层本体——
 *   portal 后两者都在判定面内）/Tab（原生序续走）/提交。开态才挂监听。浮层根
 *   拦 pointerdown：菜单 portal 挂 body 后在宿主容器（面板 aside）之外——点选
 *   不得触发宿主的 window 点外收连坐收起。
 * - 根元素自带 .cn-props 命名空间承载（浮层同 ExpressionCompletionPopup）；
 *   视觉沿 theme.css 单源令牌，几何以 tailwind utility 留在模板。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { CompletionSource } from './completion'
import {
    PATH_PICKER_BREADCRUMB_SEPARATOR,
    pathPickerEntries,
    pathPickerParentPrefix,
    type PathPickerEntry,
    type PathPickerMode,
} from './pathPickerModel'
import { placePopupInViewport } from './popupPosition'
import { ROWS_PATH_ARRAY_BADGE } from './rowsPathPickerSource'

export interface ExpressionPathPickerProps {
    /** 裸点路径原文（壳已拆 `{{}}`；存量违例拆不动时壳原样透传，只读回显） */
    modelValue: string
    /** 候选源（面板同款注入缝）；null = 未绑声明，不渲染菜单入口整体只读 */
    source: CompletionSource | null
    /** 禁用（会话内容锁定面）：同 null 的只读呈现 */
    disabled?: boolean
    /** 展示框/菜单的可访问名（字段标签透传） */
    ariaLabel?: string
    /** 空值占位文案 */
    placeholder?: string
    /** 终点形态：'resource' = 叶子终点（缺省）；'rowsPath' = 数组终点 */
    mode?: PathPickerMode
    /** 根盒布局/状态类透传（PropertyField 下发：col-span-2、cn-field--expression/invalid
     *  落根盒——描边经 theme.css 后代选择器落到只读展示框） */
    className?: string
    /** 点选提交（数组/叶子终点；壳层映射回 input+change 双事件） */
    onPick?: (path: string) => void
}

interface PickerLevel {
    /** 取层入参（'' = 头部层；下钻层 = 父路径 + 补全尾点） */
    readonly prefix: string
    /** 返回行展示的父路径（'' = 根级） */
    readonly label: string
    readonly entries: readonly PathPickerEntry[]
}

interface PickerRow {
    readonly entry: PathPickerEntry
    readonly prefix: string
}

export function ExpressionPathPicker({
    modelValue,
    source,
    disabled = false,
    ariaLabel,
    placeholder,
    mode,
    className,
    onPick,
}: ExpressionPathPickerProps): ReactNode {
    /** 菜单入口在场面：未绑声明/禁用都不渲染（引用以声明为门，spec §4） */
    const hasMenu = !disabled && source !== null

    const [open, setOpen] = useState(false)
    const [levels, setLevels] = useState<readonly PickerLevel[]>([])
    const [activeIndex, setActiveIndex] = useState(0)
    const [top, setTop] = useState(0)
    const [left, setLeft] = useState(0)

    const rootRef = useRef<HTMLDivElement | null>(null)
    const toggleButtonRef = useRef<HTMLButtonElement | null>(null)
    const menuRootRef = useRef<HTMLDivElement | null>(null)

    const currentLevel: PickerLevel | null = levels[levels.length - 1] ?? null

    /** 返回行文案：根级回退通用措辞（层级栈深度 > 0 才渲染返回行） */
    const backLabel = (() => {
        const parent = levels[levels.length - 2]
        if (parent === undefined) return ''
        return parent.label === '' ? '根级字段' : parent.label
    })()

    /** 空层提示文案（spec D6）：rowsPath 面 = 无可达行数组的显式引导；resource 面 = 既有弱提示 */
    const emptyText = mode === 'rowsPath' ? '声明中未发现行数组，请检查数据源绑定' : '无可选字段'

    /** 徽标文案：rowsPath 面数组终点标「行数组」（展示词汇单点共享）；其余 type 原文透传 */
    function badgeText(type: string): string {
        return mode === 'rowsPath' && type === 'array' ? ROWS_PATH_ARRAY_BADGE : type
    }

    /** 当前层菜单行：条目 + 面包屑前缀（path 去尾段，根层行 '' 不渲染前缀） */
    const currentRows: readonly PickerRow[] = (currentLevel?.entries ?? []).map((entry) => ({
        entry,
        prefix: pathPickerParentPrefix(entry.path),
    }))

    const buildLevel = useCallback(
        (prefix: string, label: string): PickerLevel => ({
            prefix,
            label,
            entries: source === null ? [] : pathPickerEntries(source, prefix, mode),
        }),
        [source, mode],
    )

    /** 浮层定位（placePopupInViewport 单点：翻转 + 钳制）；首帧量不到尺寸按
     *  「放得下/原锚放」，layout effect 补量收口 */
    const reposition = useCallback((): void => {
        if (!open) return
        const anchorEl = rootRef.current
        if (anchorEl === null) return
        const rect = anchorEl.getBoundingClientRect()
        const menuEl = menuRootRef.current
        const placed = placePopupInViewport({
            anchor: rect,
            popupWidth: menuEl?.offsetWidth ?? 0,
            popupHeight: menuEl?.offsetHeight ?? 0,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
        })
        setTop(placed.top)
        setLeft(placed.left)
    }, [open])

    const openMenu = useCallback((): void => {
        if (!hasMenu || open) return
        setLevels([buildLevel('', '')])
        setActiveIndex(0)
        setOpen(true)
    }, [buildLevel, hasMenu, open])

    /** 收起（回焦触发钮）：Esc/触发钮点收路径 */
    const closeMenu = useCallback((): void => {
        if (!open) return
        dismiss()
        toggleButtonRef.current?.focus()
    }, [open])

    /** 收起（不回焦）：点外路径焦点归用户点击落点 */
    function dismiss(): void {
        setOpen(false)
        setLevels([])
        setActiveIndex(0)
    }

    function toggleMenu(): void {
        if (open) closeMenu()
        else openMenu()
    }

    /** 下钻：压层级栈（label = 进入路径尾段）；空层也压（空态行提示无下级） */
    function drillDown(entry: PathPickerEntry): void {
        if (source === null) return
        setLevels((prev) => [...prev, buildLevel(`${entry.path}.`, entry.path)])
        setActiveIndex(0)
    }

    function levelUp(): void {
        if (levels.length <= 1) return
        setLevels((prev) => prev.slice(0, -1))
        setActiveIndex(0)
    }

    /** 点选分派：可下钻 = 进入下一层；可激活终点 = 提交。判定矩阵归 pathPickerModel */
    function activate(entry: PathPickerEntry): void {
        if (entry.drillable) {
            drillDown(entry)
            return
        }
        if (!entry.activatable) return // rowsPath 死端防御（剪枝语义下对象恒可下钻，不出现）
        onPick?.(entry.path)
        closeMenu()
    }

    function activeEntry(): PathPickerEntry | null {
        return currentLevel?.entries[activeIndex] ?? null
    }

    /* ---- 键盘导航（菜单根 tabindex=-1 承焦点，开时入菜单） ---- */

    function onMenuKeydown(event: ReactKeyboardEvent<HTMLDivElement>): void {
        if (event.key === 'Escape') {
            event.preventDefault()
            closeMenu()
            return
        }
        if (event.key === 'Tab') {
            closeMenu() // 不拦：原生 Tab 序自触发钮续走
            return
        }
        const entries = currentLevel?.entries ?? []
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const count = entries.length
            if (count > 0) {
                const step = event.key === 'ArrowDown' ? 1 : count - 1
                setActiveIndex((index) => (index + step) % count)
            }
            return
        }
        if (event.key === 'ArrowRight') {
            const entry = activeEntry()
            if (entry?.drillable === true) {
                event.preventDefault()
                drillDown(entry)
            }
            return
        }
        if (event.key === 'ArrowLeft') {
            if (levels.length > 1) {
                event.preventDefault()
                levelUp()
            }
            return
        }
        if (event.key === 'Enter' || event.key === ' ') {
            const entry = activeEntry()
            if (entry !== null) {
                event.preventDefault() // 显式激活防原生 click 双跑
                activate(entry)
            }
        }
    }

    /* ---- 开态监听（挂卸随开合；点外收含浮层本体判定）+ 提交后补量 ---- */

    useEffect(() => {
        if (!open) return
        function onWindowPointerDown(event: PointerEvent): void {
            const target = event.target
            if (!(target instanceof Node)) return
            if (rootRef.current?.contains(target) === true || menuRootRef.current?.contains(target) === true) return
            dismiss()
        }
        function onWindowKeydown(event: KeyboardEvent): void {
            if (event.key === 'Escape') closeMenu()
        }
        function onViewportChange(): void {
            reposition()
        }
        window.addEventListener('pointerdown', onWindowPointerDown)
        window.addEventListener('keydown', onWindowKeydown)
        window.addEventListener('scroll', onViewportChange, true)
        window.addEventListener('resize', onViewportChange)
        return () => {
            window.removeEventListener('pointerdown', onWindowPointerDown)
            window.removeEventListener('keydown', onWindowKeydown)
            window.removeEventListener('scroll', onViewportChange, true)
            window.removeEventListener('resize', onViewportChange)
        }
        // 语义实现：收起路径的编排（回焦与否）由 dismiss/closeMenu 各自承担
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, reposition])

    // 首帧/层级切换补量：菜单体提交渲染后按实际尺寸钳位（jsdom 零尺寸幂等跳过）
    useLayoutEffect(() => {
        if (open) reposition()
    }, [open, levels, reposition])

    // 开时焦点入菜单根（tabindex=-1 可编程聚焦）
    useEffect(() => {
        if (open) menuRootRef.current?.focus()
    }, [open])

    const ariaLabelSuffix = ariaLabel === undefined ? '选择字段路径' : `选择字段路径（${ariaLabel}）`
    const menuAriaLabel = ariaLabel === undefined ? '字段路径菜单' : `${ariaLabel} 字段路径菜单`

    return (
        <div ref={rootRef} className={`cn-pathpicker flex w-full items-center gap-1.5${className !== undefined ? ` ${className}` : ""}`}>
            {/* 只读展示框：modelValue 原文回显（存量违例原样透传展示），零手输缝 */}
            <div
                className="cn-pathpicker__value min-w-0 flex-1 truncate rounded-md border border-cn-field-line bg-cn-field px-2 py-1.5 font-mono text-[11px] leading-none text-cn-fg"
                aria-label={ariaLabel}
                title={modelValue}
            >
                {modelValue === '' ? (placeholder ?? '点击右侧按钮选择字段') : modelValue}
            </div>
            {hasMenu && (
                <button
                    ref={toggleButtonRef}
                    type="button"
                    className="cn-pathpicker__toggle h-7 shrink-0 rounded-md border border-cn-field-line bg-cn-field px-1.5 text-[11px] leading-none text-cn-muted transition-colors duration-100 hover:border-cn-muted/40 hover:text-cn-fg"
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-label={ariaLabelSuffix}
                    title="选择字段路径"
                    onClick={toggleMenu}
                >
                    ▾
                </button>
            )}
            {/* 级联菜单浮层：portal 到 body，单面板逐层下钻（层级栈 + 返回行） */}
            {open &&
                currentLevel !== null &&
                createPortal(
                    <div
                        ref={menuRootRef}
                        className="cn-props cn-pathpicker__menu fixed z-50 max-h-[240px] min-w-[180px] max-w-[280px] overflow-y-auto rounded-md border border-cn-field-line py-1 text-[11px] leading-none"
                        style={{ top: `${top}px`, left: `${left}px` }}
                        role="menu"
                        aria-label={menuAriaLabel}
                        tabIndex={-1}
                        onKeyDown={(event) => {
                            event.stopPropagation()
                            onMenuKeydown(event)
                        }}
                        onPointerDown={(event) => {
                            event.stopPropagation()
                        }}
                    >
                        {/* 返回行（层级栈深度 > 0）：‹ 目的地（父路径/根级） */}
                        {levels.length > 1 && (
                            <button
                                type="button"
                                role="menuitem"
                                className="cn-pathpicker__back flex w-full items-center gap-1 border-b border-cn-line/70 px-2 py-1.5 text-left text-cn-muted"
                                onClick={levelUp}
                            >
                                <span aria-hidden="true">‹</span>
                                <span className="truncate font-mono">{backLabel}</span>
                            </button>
                        )}
                        {/* 空层提示（声明为空/无可达行数组/行 schema 未解析）：非交互弱提示行 */}
                        {currentLevel.entries.length === 0 && (
                            <div className="cn-pathpicker__empty px-2 py-2 text-cn-muted">{emptyText}</div>
                        )}
                        {currentRows.map((row, index) => (
                            <button
                                key={row.entry.path}
                                type="button"
                                role="menuitem"
                                className={
                                    index === activeIndex
                                        ? 'cn-pathpicker__option cn-pathpicker__option--active flex w-full items-center gap-1.5 px-2 py-1.5 text-left'
                                        : 'cn-pathpicker__option flex w-full items-center gap-1.5 px-2 py-1.5 text-left'
                                }
                                aria-label={row.entry.path}
                                title={row.entry.path}
                                onClick={() => activate(row.entry)}
                                onMouseMove={() => setActiveIndex(index)}
                            >
                                {/* 面包屑前缀：非根层行弱化父路径，点选途中全路径可见；
                                    min-w-0 truncate 可截，段名 shrink-0 尾段恒可见 */}
                                {row.prefix !== '' && (
                                    <span className="cn-pathpicker__prefix min-w-0 truncate font-mono text-cn-muted">
                                        {row.prefix} {PATH_PICKER_BREADCRUMB_SEPARATOR}
                                    </span>
                                )}
                                <span
                                    className={
                                        row.prefix === ''
                                            ? 'cn-pathpicker__segment min-w-0 truncate font-mono text-cn-fg'
                                            : 'cn-pathpicker__segment max-w-full shrink-0 truncate font-mono text-cn-fg'
                                    }
                                >
                                    {row.entry.item.segment}
                                </span>
                                {row.entry.item.type !== undefined && (
                                    <span className="shrink-0 rounded-sm bg-cn-field px-1 py-0.5 text-[9px] leading-none text-cn-muted">
                                        {badgeText(row.entry.item.type)}
                                    </span>
                                )}
                                {(row.entry.item.description ?? row.entry.item.title) !== undefined && (
                                    <span className="min-w-0 flex-1 truncate text-[10px] leading-none text-cn-muted">
                                        {row.entry.item.description ?? row.entry.item.title}
                                    </span>
                                )}
                                {/* 可下钻指示（object/结构节点）：点选进入下一层 */}
                                {row.entry.drillable && (
                                    <span className="cn-pathpicker__drill ml-auto shrink-0 text-cn-muted" aria-hidden="true">
                                        ›
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>,
                    document.body,
                )}
        </div>
    )
}
