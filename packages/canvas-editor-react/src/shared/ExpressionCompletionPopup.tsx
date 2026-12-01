/**
 * ExpressionCompletionPopup：表达式路径补全浮层（vue 包 shared/
 * ExpressionCompletionPopup.vue 同源镜像）。shared 域切片：属性面板与画布文本
 * 编辑两域共用的呈现件，经域 barrel 出口。
 *
 * - portal 到 body + fixed 定位（躲 288px 面板 overflow 裁剪），锚点坐标由
 *   useExpressionCompletion 测算（mirror div 光标测量），随 scroll/resize 重算；
 * - 根元素自带 .cn-props：portal 后脱离面板 DOM 子树，靠它重建令牌命名空间
 *   （theme.css 的 --cn-* 系在浮层内照常解析，日间随 html 信号整组切换）；
 * - 根拦 mousedown（prevent + stop）：点击候选不夺宿主焦点（浮层不因失焦误
 *   关）、不冒泡到 document 的点外关闭；根拦 pointerdown（stop）：宿主带
 *   「window pointerdown 点外收」的容器会在点选候选时先收起撕掉浮层，click
 *   接受永不到达；点选经 onSelect 上抛由宿主 accept；
 * - 候选说明展示回落 description ?? title（D8 两字段分离透传，二者皆缺省维持
 *   现状）；
 * - 视觉沿 theme.css 令牌（cn-field/cn-accent 系），option 几何以 tailwind
 *   utility 留在模板，抬升底色/阴影与高亮态收口在 theme.css。
 * - 高亮项跟随：activeIndex 变化后滚进可视区（max-height 滚动时）；jsdom 无
 *   此 API 走可选调用。根元素经 rootRef 回调外露（宿主量宽收口用）。
 */
import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { ExpressionCompletionState } from './useExpressionCompletion'

export interface ExpressionCompletionPopupProps {
    /** 浮层呈现态（useExpressionCompletion 的 popup 快照） */
    state: ExpressionCompletionState
    /** 候选点选（含键盘 Enter/Tab 接受路径的宿主回接） */
    onSelect: (index: number) => void
    /** 浮层根元素回调（宿主量宽做视口右缘收口；未挂载 null） */
    rootRef?: (el: HTMLElement | null) => void
}

export function ExpressionCompletionPopup({ state, onSelect, rootRef }: ExpressionCompletionPopupProps): ReactNode {
    const rootRefInternal = useRef<HTMLDivElement | null>(null)

    // 键盘导航跟随：高亮项滚进可视区（max-height 滚动时）；jsdom 无此 API 走可选调用
    useEffect(() => {
        rootRefInternal.current?.querySelector('.cn-completion__option--active')?.scrollIntoView?.({ block: 'nearest' })
    }, [state.activeIndex])

    if (!state.open) return null

    return createPortal(
        <div
            ref={(el) => {
                rootRefInternal.current = el
                rootRef?.(el)
            }}
            className="cn-props cn-completion fixed z-50 max-h-[200px] min-w-[140px] max-w-[280px] overflow-y-auto rounded-md border border-cn-field-line py-1 text-[11px] leading-none"
            style={{ top: `${state.top}px`, left: `${state.left}px` }}
            onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => {
                event.preventDefault()
                event.stopPropagation()
            }}
            onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
                event.stopPropagation()
            }}
        >
            {/* listbox 只含 option 子节点（严格 ARIA） */}
            <div role="listbox" aria-label="表达式路径候选">
                {state.items.map((item, index) => (
                    <button
                        key={`${index}:${item.segment}`}
                        type="button"
                        role="option"
                        className={
                            index === state.activeIndex
                                ? 'cn-completion__option cn-completion__option--active flex w-full items-center gap-1.5 px-2 py-1.5 text-left'
                                : 'cn-completion__option flex w-full items-center gap-1.5 px-2 py-1.5 text-left'
                        }
                        aria-selected={index === state.activeIndex}
                        title={item.path ?? item.segment}
                        onClick={() => onSelect(index)}
                    >
                        <span className="cn-completion__segment font-mono text-cn-fg">{item.segment}</span>
                        {item.type !== undefined && (
                            <span className="shrink-0 rounded-sm bg-cn-field px-1 py-0.5 text-[9px] leading-none text-cn-muted">
                                {item.type}
                            </span>
                        )}
                        {/* 展示回落 description ?? title（D8：两字段分离透传，回落归浮层；皆缺省不渲染） */}
                        {(item.description ?? item.title) !== undefined && (
                            <span className="truncate text-[10px] leading-none text-cn-muted">
                                {item.description ?? item.title}
                            </span>
                        )}
                    </button>
                ))}
            </div>
        </div>,
        document.body,
    )
}
