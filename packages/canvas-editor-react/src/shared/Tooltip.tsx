/**
 * Tooltip：悬停/聚焦延迟气泡提示（vue 包 shared/Tooltip.vue 同源镜像）。
 * 包裹任意控件后，悬停满延迟档或键盘聚焦弹出深色纯文本气泡；离开/失焦/按下
 * 即隐。
 *
 * - 触发：mouseenter（悬停）经延迟档出泡（缺省 300ms，props 可调）；focusin
 *   （键盘聚焦）即时出泡——键盘用户不等延迟；
 * - 隐藏三路：mouseleave / focusout / pointerdown。pointerdown 监听挂 wrapper
 *   capture 段：工具条按钮类控件由根拦 pointerdown、下拉触发钮等输入件类
 *   stopPropagation 放行夺焦——capture 先于两者的目标/冒泡段，两种形态下气泡
 *   都隐藏（与 vue 版同款时序）；
 * - 气泡 portal 到 body、fixed 定位复用 shared popupPosition 纯函数
 *   （placePopupInViewport：下方优先、放不下上翻、视口钳位）：首帧按 wrapper
 *   rect + 零尺寸落锚（免测高），提交渲染后按气泡实际尺寸补钳位——尺寸量不到
 *   （0）时纯函数按「放得下/原锚放」处理，不误翻转（降级路径，jsdom 恒走此
 *   路）。换算只在出泡时发生一次，pan/resize 不跟随（瞬时浮示可接受）；
 *   宿主前提：wrapper 祖先链不得有 transform/filter——会劫持 fixed 包含块致
 *   错位（DropdownMenu 同款前提）。
 * - 无障碍：气泡 role=tooltip + 稳定 id（模块序数生成——同实例开合复用、跨
 *   实例唯一；包内无 SSR 面，useId 跨应用同 id 反而撞号）；显示时给被包裹控件
 *   （wrapper 首个元素子节点）写 aria-describedby 指向气泡 id、隐藏时摘除。
 * - 气泡 pointer-events: none（被动浮示，不劫持指针）；z-50 在 DropdownMenu
 *   弹层（z-40）及其 submenu（z-41）之上。两者与暗色主题令牌一样归样式表面，
 *   jsdom 不算样式表不可断言。
 *
 * 主题令牌出自 theme.css（单源）：气泡 portal 出 wrapper 子树后不再是
 * .cn-tooltip 后代，但气泡自身带 portal 根类 .cn-tooltip__bubble（主题令牌
 * 消费），经 html 祖先链继承主题信号。data-tooltip 钩子供测试/目验定位。
 * 组件自有样式收口 Tooltip.css（vue 版 scoped 样式的镜像）。
 */
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { placePopupInViewport } from './popupPosition'
import './Tooltip.css'

/** 悬停延迟档缺省值（ms）：spec「约 300ms」——原生 title 约 1s 的感知问题由短档解决 */
const TOOLTIP_DEFAULT_DELAY_MS = 300

/** 气泡 id 序数：同实例开合复用同 id（稳定）、跨实例唯一（同页多 Tooltip
 * aria-describedby 不撞号）；包内无 SSR 面，无 hydration 前后一致性诉求 */
let tooltipSeq = 0

export interface TooltipProps {
    /** 气泡文案（纯文本；富内容不做，spec Out of Scope） */
    label: string
    /** 悬停延迟毫秒（键盘聚焦即时显示不走本档）；缺省 300 */
    delay?: number
    /** wrapper 布局类透传（面板宫格 flex-1/min-w-0 等消费） */
    className?: string
    children: ReactNode
}

export function Tooltip({ label, delay = TOOLTIP_DEFAULT_DELAY_MS, className, children }: TooltipProps): ReactNode {
    const wrapperRef = useRef<HTMLDivElement | null>(null)
    const bubbleRef = useRef<HTMLDivElement | null>(null)
    const [visible, setVisible] = useState(false)
    const [position, setPosition] = useState({ top: 0, left: 0 })
    /** 气泡稳定 id（aria-describedby 关联目标；同一实例开合复用，跨实例唯一） */
    const tooltipId = useRef(`cn-tooltip-${++tooltipSeq}`).current
    const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    function clearHoverTimer(): void {
        if (hoverTimer.current !== null) {
            clearTimeout(hoverTimer.current)
            hoverTimer.current = null
        }
    }

    /** 被包裹控件 = wrapper 首个元素子节点（气泡 portal 出去后 wrapper 子树只剩 children） */
    function wrappedControl(): Element | null {
        return wrapperRef.current?.firstElementChild ?? null
    }

    /** 出泡：首帧按 wrapper rect + 零尺寸落锚（免测高），提交渲染后按气泡实际
     *  尺寸补钳位（layout effect）；显示同时给被包裹控件写 aria-describedby */
    function show(): void {
        const anchorRect = wrapperRef.current?.getBoundingClientRect()
        if (anchorRect) {
            setPosition(
                placePopupInViewport({
                    anchor: { top: anchorRect.top, bottom: anchorRect.bottom, left: anchorRect.left },
                    popupWidth: 0,
                    popupHeight: 0,
                    viewportWidth: window.innerWidth,
                    viewportHeight: window.innerHeight,
                }),
            )
        }
        setVisible(true)
        wrappedControl()?.setAttribute('aria-describedby', tooltipId)
    }

    /** 隐：清挂起的悬停定时器 + 摘 aria-describedby（挂起期隐 = 定时器作废不出泡） */
    function hide(): void {
        clearHoverTimer()
        setVisible((current) => {
            if (!current) return current
            wrappedControl()?.removeAttribute('aria-describedby')
            return false
        })
    }

    /** 悬停武装延迟档；重复进入重置（清旧定时器再挂） */
    function onEnter(): void {
        clearHoverTimer()
        hoverTimer.current = setTimeout(() => {
            hoverTimer.current = null
            show()
        }, delay)
    }

    /** 键盘聚焦即时出泡：清挂起的悬停定时器（focus 已到不等延迟档） */
    function onFocusIn(): void {
        clearHoverTimer()
        show()
    }

    // 出泡后的补钳位：气泡真实尺寸量到（非 jsdom/非首帧）才收口；已被收起的
    // 竞态兜底不补（visible=false 时 refs 已卸载）
    useLayoutEffect(() => {
        if (!visible) return
        const anchorRect = wrapperRef.current?.getBoundingClientRect()
        const bubbleRect = bubbleRef.current?.getBoundingClientRect()
        if (anchorRect === undefined || bubbleRect === undefined) return
        setPosition(
            placePopupInViewport({
                anchor: { top: anchorRect.top, bottom: anchorRect.bottom, left: anchorRect.left },
                popupWidth: bubbleRect.width,
                popupHeight: bubbleRect.height,
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
            }),
        )
    }, [visible])

    // 卸载清挂起的悬停定时器（定时器是包外资源，随组件生命周期有归宿）
    useEffect(() => clearHoverTimer, [])

    function onPointerDownCapture(event: ReactPointerEvent<HTMLDivElement>): void {
        void event
        hide()
    }

    function onMouseEnter(_event: ReactMouseEvent<HTMLDivElement>): void {
        onEnter()
    }

    return (
        <div
            ref={wrapperRef}
            className={className !== undefined ? `cn-tooltip ${className}` : 'cn-tooltip'}
            onMouseEnter={onMouseEnter}
            onMouseLeave={hide}
            // React 的 onFocus/onBlur 委托在 focusin/focusout（可冒泡）上——原生
            // focus 事件不冒泡，键盘聚焦与 vue 版 @focusin 语义等价
            onFocus={onFocusIn}
            onBlur={hide}
            onPointerDownCapture={onPointerDownCapture}
        >
            {children}
            {visible &&
                createPortal(
                    <div
                        id={tooltipId}
                        ref={bubbleRef}
                        role="tooltip"
                        className="cn-tooltip__bubble"
                        data-tooltip=""
                        style={{ top: `${position.top}px`, left: `${position.left}px` }}
                    >
                        {label}
                    </div>,
                    document.body,
                )}
        </div>
    )
}
