/**
 * DropdownMenu：轻量下拉菜单底座（vue 包 shared/DropdownMenu.vue 同源镜像）——
 * 触发钮 + 弹层菜单一体的呈现件。两类消费面：
 * - 工具栏形态（内建 ghost 触发钮 + 向下弹层）：items 传参即用；
 * - 旧菜单迁移形态（状态栏缩放菜单 / 面板＋）：`trigger` render-prop 自绘触发钮
 *   （受控 props 见 DropdownMenuSlotProps；a11y 两属性由消费方写在自绘钮上），
 *   `direction="up"` 向上弹层（状态栏贴视口底缘），`body` render-prop 承载菜单体
 *   附加内容（面板＋ rowsPath 表单——keepsOpen 项交换 items 后表单留场，创建/
 *   取消经 closeMenu 自管收起），`onClosed` 回调供消费方做随收清理（表单态重置）。
 *
 * - 开合与收起逻辑在 useDropdownMenu（另有单测）：触发钮点击开合；开时点外收
 *   （容器包含判定）、Esc 收（window keydown，开态才挂监听）；
 * - a11y 对齐状态栏缩放菜单先例：触发钮 aria-haspopup="menu" + aria-expanded，
 *   菜单 role="menu" + 项 role="menuitem"；
 * - 菜单项契约见 DropdownMenuItem：分发即收（keepsOpen 项例外）+ 回焦触发钮
 *   （APG menu button 惯例）；'separator' 条目渲染分段分隔线；
 * - 键盘导航：开时焦点入菜单（首个启用项，全置灰兜底落菜单根 tabindex=-1）；
 *   菜单内 ↑↓ 循环移动、Home/End 首尾，跳过置灰项（原生 disabled 不可聚焦）；
 *   Enter/Space 显式激活（preventDefault 抑制原生 click 防双跑）；Esc/Tab 收起
 *   并先把焦点送回触发钮，Tab 不 preventDefault（浏览器原生 Tab 随即自触发钮
 *   继续移焦）；body render-prop 内的可编辑目标（输入框/按钮）方向键/Tab 让路
 *   不收菜单（isEditableEventTarget 守卫）。菜单根 onKeyDown stopPropagation：
 *   焦点在菜单内时按键不再到 window——画布手势/微调不感知；
 * - 弹层 fixed 定位 + 内联视口坐标：打开时按触发钮 rect 取首帧锚点（down = top
 *   锚「下缘 + 间隙」、up = bottom 锚「视口高 − 上缘 + 间隙」，两式都免测高），
 *   渲染后按实际尺寸钳位进视口（layout effect）。宿主前提：触发钮祖先链不得有
 *   transform/filter/backdrop-filter——都会劫持 fixed 包含块致错位。
 * - submenu 两段式条目：主体点击/Enter = run + 收整个菜单（直建语义），右缘 ▸ 钮
 *   悬停/点击唤出 children 二级浮层；交互门控归 nextOpenSubmenu 纯函数（单开不
 *   变量）、落位归 placeSubmenuInViewport（右缘放不下翻左）、二级键盘归
 *   submenuKeyAction；移出菜单收二级；▸→浮层的跨界由浮层 ::before 桥接命中区
 *   覆盖。
 *
 * 样式自带令牌（DropdownMenu.css 副作用引入，vue 版 scoped 样式的镜像）：触发钮
 * ghost 形态、菜单壳/二级浮层暗色抬升面；自带主题不依赖宿主接线，也不渗漏。
 * data-dropdown-* 钩子供目验定位。
 */
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'

import { isEditableEventTarget } from './editableTarget'
import { PanelIcon } from './PanelIcon'
import {
    SUBMENU_GAP_PX,
    focusTargetOnMenuClose,
    focusTargetOnOpen,
    focusTargetOnSubmenuClose,
    isSubmenuEntry,
    nextEnabledItemIndex,
    nextOpenSubmenu,
    placeSubmenuInViewport,
    submenuKeyAction,
    useDropdownMenu,
    type DropdownMenuEntry,
    type DropdownMenuItem,
    type DropdownMenuSlotProps,
    type DropdownSubmenuEntry,
    type MenuFocusKey,
    type SubmenuAnchorBox,
    type SubmenuPlacement,
} from './useDropdownMenu'
import './DropdownMenu.css'

/** 弹层与触发钮的屏幕间隙（原 CSS top: calc(100% + 6px) 的 6px） */
const MENU_GAP_PX = 6
/** 视口钳位的屏幕边距（右键菜单 openAt 同值） */
const VIEWPORT_MARGIN_PX = 2

/** 菜单体首帧定位（left 与 top/bottom 之一随 direction；渲染后钳位） */
interface MenuPlacement {
    left: number
    edge: 'top' | 'bottom'
    offset: number
}

const INITIAL_SUBMENU_PLACEMENT: SubmenuPlacement = { left: 0, top: 0, side: 'right' }

export interface DropdownMenuProps {
    /** 触发钮文案（▾ 收合指示组件自带）+ 菜单 aria-label */
    label: string
    items: readonly DropdownMenuEntry[]
    /** 触发钮悬停说明；缺省回落 label */
    title?: string
    /** 弹层方向：down = 触发钮下缘向下（工具栏缺省）；up = 上缘向上（状态栏贴视口底缘） */
    direction?: 'up' | 'down'
    /** 菜单收起回调（开→收即发，收起三路 + 分发都覆盖）：消费方随收清理用 */
    onClosed?: () => void
    /** 自定义触发钮 render-prop（受控 props）；缺省渲染内建 ghost 钮 */
    trigger?: (slotProps: DropdownMenuSlotProps) => ReactNode
    /** 菜单体附加内容 render-prop（渲染在菜单项之后）：容器包含判定覆盖——内含点击不收 */
    body?: (slotProps: DropdownMenuSlotProps) => ReactNode
}

export function DropdownMenu({ label, items, title, direction = 'down', onClosed, trigger, body }: DropdownMenuProps): ReactNode {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const triggerRef = useRef<HTMLElement | null>(null)
    const menuRef = useRef<HTMLDivElement | null>(null)
    const { open, toggle, closeMenu } = useDropdownMenu({ containerRef })

    /** 在场二级（单开不变量，以条目引用为键）：null = 全关 */
    const [openSubmenu, setOpenSubmenu] = useState<DropdownSubmenuEntry | null>(null)
    const [submenuPosition, setSubmenuPosition] = useState<SubmenuPlacement>(INITIAL_SUBMENU_PLACEMENT)
    /** 二级浮层首帧锚盒（▸ 钮视口 rect；渲染后钳位以它为锚，身份随每次落位刷新） */
    const submenuAnchorRef = useRef<SubmenuAnchorBox | null>(null)
    const [menuPosition, setMenuPosition] = useState<MenuPlacement>({ left: 0, edge: 'top', offset: 0 })

    // 开态快照 ref：事件回调读现值（setState 后同帧内闭包仍是旧值）
    const openRef = useRef(open)
    openRef.current = open

    /** 菜单收起随收清理（开→收即发）：二级随菜单收起一并复位（点外收/触发钮点收
     *  路径不走二级收口，这里兜底）。wasOpen 守卫免挂载首帧误发 */
    const wasOpenRef = useRef(false)
    useLayoutEffect(() => {
        if (open) {
            wasOpenRef.current = true
            return
        }
        if (wasOpenRef.current === false) return
        wasOpenRef.current = false
        setOpenSubmenu(null)
        onClosed?.()
    }, [open, onClosed])

    const setTriggerRef = useCallback((el: HTMLElement | null): void => {
        triggerRef.current = el
    }, [])

    /** 收起回焦触发钮：点外收（composable window 监听路径）不回焦——焦点归用户
     *  点击落点；其余组件内发起的收起（激活/Esc/Tab/触发钮点收）都回焦 */
    const focusTrigger = useCallback((): void => {
        focusTargetOnMenuClose(triggerRef.current)?.focus()
    }, [])

    /** 非 separator 条目（DOM 项序与过滤序一致，激活分发与导航同源） */
    const itemEntries = useCallback((): Array<DropdownMenuItem | DropdownSubmenuEntry> => {
        return items.filter((entry): entry is DropdownMenuItem | DropdownSubmenuEntry => entry !== 'separator')
    }, [items])

    /** 菜单项元素（DOM 序，导航落点与激活分发共用同一查询） */
    function menuItemEls(): HTMLElement[] {
        return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[data-dropdown-item]') ?? [])
    }

    /** submenu 形态条目（与 [data-dropdown-submenu-host] DOM 序一一对齐） */
    function submenuEntries(): DropdownSubmenuEntry[] {
        return itemEntries().filter(isSubmenuEntry)
    }

    /** 两段式行宿主元素（DOM 序，键盘 → 开二级的条目定位用） */
    function submenuHostEls(): HTMLElement[] {
        return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[data-dropdown-submenu-host]') ?? [])
    }

    /** 当前在场二级浮层（单开不变量 → 至多一个，按钩子直查免 ref 簿记） */
    function submenuFlyoutEl(): HTMLElement | null {
        return menuRef.current?.querySelector<HTMLElement>('[data-dropdown-submenu]') ?? null
    }

    /** 二级子项元素（浮层 DOM 序，键盘导航落点与开入落点共用同一查询） */
    function submenuItemEls(): HTMLElement[] {
        return Array.from(submenuFlyoutEl()?.querySelectorAll<HTMLElement>('[data-dropdown-submenu-item]') ?? [])
    }

    /** 菜单内导航（↑↓/Home/End）：落点计算在 nextEnabledItemIndex 纯函数（有单
     *  测），全置灰返回 -1 时焦点回菜单根 */
    const moveMenuFocus = useCallback((key: MenuFocusKey): void => {
        const menu = menuRef.current
        if (menu === null) return
        const els = menuItemEls()
        const enabled = els.map((el) => el.hasAttribute('disabled') === false)
        const current = document.activeElement instanceof HTMLElement ? els.indexOf(document.activeElement) : -1
        const next = nextEnabledItemIndex(enabled, current, key)
        if (next === -1) {
            menu.focus()
            return
        }
        els[next]?.focus()
    }, [])

    /** 分发（动作即关同款）+ 回焦触发钮；keepsOpen 项例外——执行后菜单留场；
     *  两段式主体无条件收（主体点击 = run + 收菜单，无 keepsOpen 形态） */
    const run = useCallback(
        (item: DropdownMenuItem | DropdownSubmenuEntry): void => {
            item.run()
            if (isSubmenuEntry(item) === false && item.keepsOpen === true) return
            closeMenu()
            focusTrigger()
        },
        [closeMenu, focusTrigger],
    )

    /** 键盘激活焦点项：run（内含收起 + 回焦触发钮）；置灰项不可聚焦，防御性再判 */
    function activateItem(target: HTMLElement): void {
        const entry = itemEntries()[menuItemEls().indexOf(target)]
        if (entry !== undefined && entry.disabled !== true) run(entry)
    }

    /** 二级子项激活（Enter/Space 显式激活防双跑）：run（内含收整个菜单 + 回焦触
     *  发钮）；置灰项不可聚焦，防御性再判 */
    function activateSubmenuItem(target: HTMLElement): void {
        const entry = openSubmenu
        if (entry === null) return
        const els = submenuItemEls()
        const child = entry.children.filter((item): item is DropdownMenuItem => item !== 'separator')[els.indexOf(target)]
        if (child !== undefined && child.disabled !== true) run(child)
    }

    /** 二级内导航（↑↓/Home/End）：落点计算复用 nextEnabledItemIndex，全置灰兜底
     *  回焦浮层根——主菜单 moveMenuFocus 同式 */
    const moveSubmenuFocus = useCallback((key: MenuFocusKey): void => {
        const flyout = submenuFlyoutEl()
        if (flyout === null) return
        const els = submenuItemEls()
        const enabled = els.map((el) => el.hasAttribute('disabled') === false)
        const current = document.activeElement instanceof HTMLElement ? els.indexOf(document.activeElement) : -1
        const next = nextEnabledItemIndex(enabled, current, key)
        if (next === -1) {
            flyout.focus()
            return
        }
        els[next]?.focus()
    }, [])

    /** 收二级并回焦 ▸（键盘收路径——←/Esc）：焦点所在两段行定位宿主，回焦同宿主
     *  ▸ 钮（APG「关子菜单回父项」惯例）；焦点不在行内只收不迁焦 */
    const closeSubmenuToArrow = useCallback((): void => {
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const arrow = focusTargetOnSubmenuClose(active)
        setOpenSubmenu(null)
        arrow?.focus()
    }, [])

    /** 开时焦点入菜单：首个启用项，全置灰兜底落菜单根（提交渲染后 layout effect
     *  调用；等待期间已被收起的竞态兜底不落焦） */
    const focusIntoMenu = useCallback((): void => {
        if (openRef.current === false) return
        const menu = menuRef.current
        if (menu === null) return
        focusTargetOnOpen(menuItemEls(), menu).focus()
    }, [])

    /** 点击开合 + 打开时定位：同步取触发钮 rect 落首帧锚点（down = top 锚 / up =
     *  bottom 锚，均免测高）；开路焦点入菜单元支——由 [open] layout effect 统一
     *  承担（钳位 + 入焦）。触发钮点收路径回焦触发钮 */
    const handleToggle = useCallback((): void => {
        if (openRef.current === false) {
            const rect = triggerRef.current?.getBoundingClientRect()
            if (rect) {
                setMenuPosition(
                    direction === 'up'
                        ? { left: rect.left, edge: 'bottom', offset: window.innerHeight - rect.top + MENU_GAP_PX }
                        : { left: rect.left, edge: 'top', offset: rect.bottom + MENU_GAP_PX },
                )
            }
        } else {
            focusTrigger()
        }
        toggle()
    }, [direction, focusTrigger, toggle])

    /** 首帧锚点渲染后补钳位 + 焦点入菜单（提交后菜单 rect 可量；jsdom 零尺寸按
     *  「放得下」处理只钳下限，与 vue 版同语义） */
    useLayoutEffect(() => {
        if (open === false) return
        const rect = menuRef.current?.getBoundingClientRect()
        if (rect) {
            setMenuPosition((current) => ({
                left: Math.max(VIEWPORT_MARGIN_PX, Math.min(current.left, window.innerWidth - rect.width - VIEWPORT_MARGIN_PX)),
                edge: current.edge,
                offset: Math.max(VIEWPORT_MARGIN_PX, Math.min(current.offset, window.innerHeight - rect.height - VIEWPORT_MARGIN_PX)),
            }))
        }
        focusIntoMenu()
    }, [open, focusIntoMenu])

    /**
     * 菜单根按键路由（onKeyDown stopPropagation：菜单内按键模态化，不到 window；
     * 二级浮层是菜单体 DOM 后代，同经本路由）。
     *
     * 二级浮层内按键全序归 submenuKeyAction（纯函数有单测）：↑↓/Home/End 循环
     * 推进跳置灰、←/Esc 收二级（菜单留场、焦点回 ▸）、Enter/Space 显式激活子项
     * （preventDefault 抑制原生钮激活防双跑）、Tab 收整个菜单（不 preventDefault）。
     *
     * 主菜单：Esc 两段收（二级在场先收二级再收菜单——window 路径即焦点不在菜单
     * 内仍一次收整个，指针用户兜底语义）；Tab 让路可编辑目标（body 表单内的输入
     * 框/按钮），其余 Tab 收起回焦触发钮；Enter/Space 显式激活并 preventDefault；
     * ↑↓/Home/End 先让路可编辑目标再推进（跳置灰）；→ 在两段式行内开本行二级
     * （焦点入首个启用子项），普通项 no-op；其余按键吞掉。
     */
    function onMenuKeydown(event: ReactKeyboardEvent<HTMLDivElement>): void {
        const key = event.key
        const target = event.target

        // 二级浮层子项上的按键：全序归 submenuKeyAction（纯函数有单测）
        if (target instanceof HTMLElement && target.matches('[data-dropdown-submenu-item]')) {
            const action = submenuKeyAction(key)
            if (action.type === 'move') {
                event.preventDefault()
                moveSubmenuFocus(action.key)
                return
            }
            if (action.type === 'close') {
                event.preventDefault()
                closeSubmenuToArrow()
                return
            }
            if (action.type === 'activate') {
                event.preventDefault()
                activateSubmenuItem(target)
                return
            }
            if (action.type === 'close-menu') {
                closeMenu()
                focusTrigger()
                return
            }
            return
        }

        // Esc 两段收：二级在场先收二级（焦点回 ▸），否则收菜单回触发钮
        if (key === 'Escape') {
            if (openSubmenu !== null) {
                closeSubmenuToArrow()
                return
            }
            closeMenu()
            focusTrigger()
            return
        }
        if (key === 'Tab') {
            // Tab 让路可编辑目标（body 表单内的输入框/按钮——原生移焦走表单序）
            if (target instanceof HTMLElement && target.matches('[data-dropdown-item]') === false && isEditableEventTarget(target)) return
            closeMenu()
            focusTrigger()
            return
        }
        if (key === 'Enter' || key === ' ') {
            if (target instanceof HTMLElement && target.matches('[data-dropdown-item]')) {
                event.preventDefault()
                activateItem(target)
            }
            return
        }
        if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
            if (target instanceof HTMLElement && target.matches('[data-dropdown-item]') === false && isEditableEventTarget(target)) return
            event.preventDefault()
            moveMenuFocus(key)
            return
        }
        // → 开二级：焦点在两段式行内（主体/▸ 同宿主）时唤出本行二级并焦点入首个
        // 启用子项；disabled 行不开（openSubmenuKeyboard 内守卫）；普通项/菜单根
        // no-op 不拦截
        if (key === 'ArrowRight') {
            const host = target instanceof HTMLElement ? target.closest<HTMLElement>('[data-dropdown-submenu-host]') : null
            if (host !== null) {
                const entry = submenuEntries()[submenuHostEls().indexOf(host)]
                if (entry !== undefined) {
                    event.preventDefault()
                    openSubmenuKeyboard(entry, host)
                }
            }
        }
        // 其余按键吞掉（stopPropagation 已阻断到 window）：焦点态菜单的模态键盘语义
    }

    // ---- submenu 键盘与焦点编排 ----

    /** 键盘开二级的待焦条目（指针路径不动焦点——焦点编排归键盘路径）；提交渲染
     *  后 layout effect 按它落焦，等待期间已换开/收起的竞态兜底不落焦 */
    const pendingFocusEntryRef = useRef<DropdownSubmenuEntry | null>(null)

    /** 主体/▸ 上 → 开二级（键盘路径）：开（单开换开）+ 落位 + 待焦标记 */
    function openSubmenuKeyboard(entry: DropdownSubmenuEntry, host: HTMLElement): void {
        if (entry.disabled === true) return
        pendingFocusEntryRef.current = entry
        setOpenSubmenu(nextOpenSubmenu(openSubmenu, { type: 'open', target: entry }))
        positionSubmenu(host.querySelector<HTMLElement>('[data-dropdown-submenu-arrow]'))
    }

    /** 二级浮层落位首帧锚（▸ 行右缘 + 间隙 / 顶对齐行顶，免测浮层高）；锚盒记入
     *  ref 供渲染后钳位翻左用 */
    const positionSubmenu = useCallback((anchor: HTMLElement | null): void => {
        if (anchor === null) return
        const rect = anchor.getBoundingClientRect()
        submenuAnchorRef.current = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
        setSubmenuPosition({ left: rect.right + SUBMENU_GAP_PX, top: rect.top, side: 'right' })
    }, [])

    /** 二级浮层渲染后按实际尺寸钳位翻左（placeSubmenuInViewport 纯函数有单测）；
     *  等待期间已换开/收起的竞态兜底不补钳位（浮层尺寸量不到保留首帧锚点） */
    useLayoutEffect(() => {
        if (openSubmenu === null) return
        const anchor = submenuAnchorRef.current
        const flyout = submenuFlyoutEl()
        const frect = flyout?.getBoundingClientRect()
        if (anchor === null || flyout === null || frect === undefined || frect.width === 0) return
        setSubmenuPosition(
            placeSubmenuInViewport({
                anchor,
                flyoutWidth: frect.width,
                flyoutHeight: frect.height,
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
            }),
        )
    }, [openSubmenu])

    /** 键盘开二级后的焦点编排：首个启用子项、全置灰兜底浮层根（focusTargetOnOpen
     *  纯函数）；竞态（已换开/已收起）不落焦 */
    useLayoutEffect(() => {
        if (openSubmenu === null) return
        const pending = pendingFocusEntryRef.current
        if (pending === null || openSubmenu !== pending) {
            pendingFocusEntryRef.current = null
            return
        }
        pendingFocusEntryRef.current = null
        if (openRef.current === false) return
        const flyout = submenuFlyoutEl()
        if (flyout === null) return
        focusTargetOnOpen(submenuItemEls(), flyout).focus()
    }, [openSubmenu])

    /** 事件当前目标（▸ 钮元素，二级定位锚）；非 HTMLElement 防御性落 null */
    function eventTargetEl(event: ReactMouseEvent): HTMLElement | null {
        return event.currentTarget instanceof HTMLElement ? event.currentTarget : null
    }

    /** ▸ 悬停开二级（门控：主体悬停不开、disabled 行不开；指针路径不动焦点——
     *  焦点编排归键盘路径）。落位在开合态落定后进行（nextOpenSubmenu 单开换开） */
    function onSubmenuArrowEnter(event: ReactMouseEvent, entry: DropdownSubmenuEntry): void {
        if (entry.disabled === true) return
        setOpenSubmenu(nextOpenSubmenu(openSubmenu, { type: 'open', target: entry }))
        positionSubmenu(eventTargetEl(event))
    }

    /** ▸ 点击翻转（已开收、未开开；悬停已开的场景点击 = 收） */
    function onSubmenuArrowClick(event: ReactMouseEvent, entry: DropdownSubmenuEntry): void {
        if (entry.disabled === true) return
        setOpenSubmenu(nextOpenSubmenu(openSubmenu, { type: 'toggle', target: entry }))
        positionSubmenu(eventTargetEl(event))
    }

    /** 移出菜单收二级（指针门控收路径）：容器含触发钮/菜单体/二级浮层，移出即收；
     *  ▸→浮层的跨界移动由浮层 ::before 桥接命中区覆盖，不触发本处误收 */
    function onContainerLeave(): void {
        setOpenSubmenu(null)
    }

    /** 触发钮按键路由（内建钮与自绘钮共用）：↓ 开菜单（键盘开菜单入口），已开
     *  （指针开菜单后焦点仍在触发钮的环境）直接把焦点送入菜单；Enter/Space 走
     *  原生钮激活语义经 click 开合，不另拦 */
    const onTriggerKeydown = useCallback(
        (event: ReactKeyboardEvent<HTMLElement>): void => {
            if (event.key !== 'ArrowDown') return
            event.preventDefault()
            if (openRef.current === false) {
                handleToggle()
                return
            }
            focusIntoMenu()
        },
        [focusIntoMenu, handleToggle],
    )

    const slotProps: DropdownMenuSlotProps = {
        open,
        toggle: handleToggle,
        closeMenu,
        triggerRef: setTriggerRef,
        onKeydown: onTriggerKeydown,
    }

    return (
        <div ref={containerRef} className="cn-dropdown" onMouseLeave={onContainerLeave}>
            {trigger !== undefined ? (
                trigger(slotProps)
            ) : (
                <button
                    ref={setTriggerRef}
                    type="button"
                    className="cn-dropdown__trigger"
                    data-dropdown-trigger
                    aria-haspopup="menu"
                    aria-expanded={open}
                    title={title ?? label}
                    onClick={handleToggle}
                    onKeyDown={onTriggerKeydown}
                >
                    {label}
                    <span className="cn-dropdown__caret" aria-hidden="true">▾</span>
                </button>
            )}
            {open && (
                <div
                    ref={menuRef}
                    className="cn-dropdown__menu"
                    role="menu"
                    aria-label={label}
                    data-dropdown-menu
                    tabIndex={-1}
                    style={
                        menuPosition.edge === 'top'
                            ? { left: `${menuPosition.left}px`, top: `${menuPosition.offset}px` }
                            : { left: `${menuPosition.left}px`, bottom: `${menuPosition.offset}px` }
                    }
                    onKeyDown={(event) => {
                        event.stopPropagation()
                        onMenuKeydown(event)
                    }}
                >
                    {items.map((entry, index) => {
                        if (entry === 'separator') {
                            return (
                                <div
                                    key={index}
                                    className="cn-dropdown__separator"
                                    role="separator"
                                    data-dropdown-separator
                                    aria-hidden="true"
                                />
                            )
                        }
                        if (isSubmenuEntry(entry)) {
                            const isOpen = openSubmenu === entry
                            return (
                                <div key={index} className="cn-dropdown__submenu-host" data-dropdown-submenu-host>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        className="cn-dropdown__item cn-dropdown__submenu-main"
                                        data-dropdown-item
                                        tabIndex={-1}
                                        disabled={entry.disabled}
                                        title={entry.title}
                                        {...entry.dataAttrs}
                                        onClick={() => run(entry)}
                                    >
                                        <span className="cn-dropdown__item-label">{entry.label}</span>
                                        {entry.shortcut !== undefined && <span className="cn-dropdown__shortcut">{entry.shortcut}</span>}
                                    </button>
                                    <button
                                        type="button"
                                        className="cn-dropdown__submenu-arrow"
                                        data-dropdown-submenu-arrow
                                        tabIndex={-1}
                                        disabled={entry.disabled}
                                        title={entry.title}
                                        aria-haspopup="menu"
                                        aria-expanded={isOpen}
                                        onClick={(event) => onSubmenuArrowClick(event, entry)}
                                        onMouseEnter={(event) => onSubmenuArrowEnter(event, entry)}
                                    >
                                        <span aria-hidden="true">▸</span>
                                    </button>
                                    {isOpen && (
                                        <div
                                            className={
                                                submenuPosition.side === 'left'
                                                    ? 'cn-dropdown__submenu cn-dropdown__submenu--left'
                                                    : 'cn-dropdown__submenu'
                                            }
                                            role="menu"
                                            aria-label={entry.label}
                                            data-dropdown-submenu
                                            tabIndex={-1}
                                            style={{ left: `${submenuPosition.left}px`, top: `${submenuPosition.top}px` }}
                                        >
                                            {entry.children.map((child, childIndex) =>
                                                child === 'separator' ? (
                                                    <div
                                                        key={childIndex}
                                                        className="cn-dropdown__separator"
                                                        role="separator"
                                                        data-dropdown-submenu-separator
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <button
                                                        key={childIndex}
                                                        type="button"
                                                        role="menuitem"
                                                        className="cn-dropdown__item"
                                                        data-dropdown-submenu-item
                                                        tabIndex={-1}
                                                        disabled={child.disabled}
                                                        title={child.title}
                                                        {...child.dataAttrs}
                                                        onClick={() => run(child)}
                                                    >
                                                        <span className="cn-dropdown__item-label">{child.label}</span>
                                                        {child.shortcut !== undefined && (
                                                            <span className="cn-dropdown__shortcut">{child.shortcut}</span>
                                                        )}
                                                    </button>
                                                ),
                                            )}
                                        </div>
                                    )}
                                </div>
                            )
                        }
                        const hasCheck = 'checked' in entry
                        return (
                            <button
                                key={index}
                                type="button"
                                role={hasCheck ? 'menuitemradio' : 'menuitem'}
                                aria-checked={hasCheck ? entry.checked : undefined}
                                className="cn-dropdown__item"
                                data-dropdown-item
                                tabIndex={-1}
                                disabled={entry.disabled}
                                title={entry.title}
                                {...entry.dataAttrs}
                                onClick={() => run(entry)}
                            >
                                {entry.icon !== undefined ? (
                                    <span className="cn-dropdown__item-lead">
                                        <PanelIcon icon={entry.icon} />
                                        <span className="cn-dropdown__item-label">{entry.label}</span>
                                    </span>
                                ) : (
                                    <span className="cn-dropdown__item-label">{entry.label}</span>
                                )}
                                {entry.shortcut !== undefined && <span className="cn-dropdown__shortcut">{entry.shortcut}</span>}
                                {hasCheck && entry.checked === true && (
                                    <span className="cn-dropdown__check" aria-hidden="true">✓</span>
                                )}
                            </button>
                        )
                    })}
                    {body !== undefined && body(slotProps)}
                </div>
            )}
        </div>
    )
}
