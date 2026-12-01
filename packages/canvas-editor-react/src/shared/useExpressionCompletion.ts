/**
 * 表达式补全浮层控件（vue 包 shared/useExpressionCompletion 同源镜像；content-
 * completion 工单 04 行为面）。
 *
 * shared 域切片：属性面板（PropertyField）与画布文本编辑两域共用。React 接线
 * 形态：composable 的宿主 ref watch → 回调 ref（hook 返回 targetRef，控件 ref
 * 直连）；reactive popup 呈现态 → useState 快照（一次刷新一 patch）；nextTick
 * 补量 → 提交后 layout effect（浮层 v-if 后下一拍量宽收口）。行为面与 vue 版
 * 逐条对齐：
 * - 触发：表达式态输入 `{{` 自动、片段内 `.`（经 input 事件）刷新候选、
 *   Ctrl/Cmd+Space 手动触发（旁路 partial 前缀过滤出全量）；光标移动
 *   （click/keyup）只做跟踪——保持/重定位/关闭，不主动开。
 * - 关闭：Esc、失焦、点外（document mousedown，浮层根拦 mousedown 免夺焦免误
 *   关）、光标离开片段（输入 `}}` 后光标出片段即同路关闭）、候选空、enabled 切
 *   false（切静态态宿主失焦路径先落 blur 关；enabled 读数在每次重算入口复核）。
 * - 接受：↑↓ 循环导航、Enter/Tab、鼠标点选；在光标锚位把替换域换成候选段
 *   （completion.ts 手术），随后对宿主派发既有 input（实时合步）+ change（收口
 *   一步历史）事件——与手工输入同路，提交管线零改动。
 * - IME 守卫在事件入口最前沿：合成期及 isComposing/keyCode 229 的键全是候选
 *   确认/预编辑操作；compositionend 后键位恢复。
 * - 锚点：mirror div 测光标（completionAnchor.ts），浮层 fixed 定位在光标下方；
 *   scroll（捕获）/resize 重算；落点经 placePopupInViewport 单点：下方放不下
 *   向上翻转、翻转仍不足钳制视口内，横向右缘收口——量不到宽高按原锚下方放
 *   （首开浮层提交渲染后 layout effect 补量）。
 * - 自动配对（工单 07）：表达式态键入第二个 `{` 自动补出 `}}`、光标回移片段
 *   内，候选浮层经 input 路径自然弹出。只认键入插入（合成期/paste 不配）；空
 *   片段 `{{}}` 退格整对删除；`}` 越过不重复。补对/删对只派发 input（实时合
 *   步，change 归接受/失焦）。
 *
 * 静态态零补全：enabled 为假时全部事件入口短路（候选源零调用）。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import {
    expressionFragmentAtCursor,
    phpTrim,
    scanExpressionFragments,
    type ExpressionScanFragment,
    type ExpressionScanOpen,
} from '@hankchen/canvas-editor'

import { applyCompletion, type CompletionItem, type CompletionSource } from './completion'
import { measureCursorAnchor } from './completionAnchor'
import { placePopupInViewport } from './popupPosition'

/** 浮层呈现态（传给 ExpressionCompletionPopup 的 state prop） */
export interface ExpressionCompletionState {
    open: boolean
    items: readonly CompletionItem[]
    activeIndex: number
    /** 视口坐标（fixed 定位；光标下缘 + 间隙） */
    top: number
    left: number
}

const CLOSED_POPUP: ExpressionCompletionState = { open: false, items: [], activeIndex: 0, top: 0, left: 0 }

/** 光标移动键：浮层开着时 keyup 重新判定光标是否仍在片段；↑↓ 归浮层导航不在此列 */
const CURSOR_MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']

export function useExpressionCompletion(options: {
    /** 表达式态开关（静态态恒闭）；每次渲染以最新闭包读数（latest-props ref） */
    enabled: () => boolean
    /** 候选源（纯函数注入缝，见 completion.ts） */
    resolve: CompletionSource
    /** 浮层根元素（可选；在场时按其量宽做视口右缘收口） */
    popupEl?: () => HTMLElement | null
    /**
     * `{{` 自动配对门（可选）：与 enabled 分离——表达式态未注入 schema 也配对
     * （配对防的是未闭合静默错，不依赖候选声明）；缺省回落 enabled。
     */
    pairing?: () => boolean
    /**
     * 锚点测量缩放（可选）：宿主整体在 CSS transform scale 系时传呈现缩放，
     * mirror 布局偏移按其折算；缺省 1（面板侧宿主无变换，行为不变）。
     */
    scale?: () => number
}): {
    /** 呈现态快照，传给浮层组件 */
    popup: ExpressionCompletionState
    /** 接受高亮项（或指定项）；浮层点选经此回接 */
    accept: (index?: number) => void
    /** 宿主输入元素回调 ref（控件 ref 直接连线；换绑/卸绑经同一入口） */
    targetRef: (node: HTMLTextAreaElement | HTMLInputElement | null) => void
} {
    const [popup, setPopup] = useState<ExpressionCompletionState>(CLOSED_POPUP)

    const elRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null)
    const composingRef = useRef(false)
    const optionsRef = useRef(options)
    optionsRef.current = options
    /** 最近一次刷新时的片段与 partial（接受手术的锚；每次刷新重算） */
    const currentRef = useRef<{ fragment: ExpressionScanFragment | ExpressionScanOpen; partial: string; cursor: number } | null>(null)
    /** 接受期间的 close 免重渲染口（手术拒绝才收口，见 accept） */
    const popupRef = useRef(popup)
    popupRef.current = popup

    const patch = useCallback((partial: Partial<ExpressionCompletionState>): void => {
        setPopup((prev) => ({ ...prev, ...partial }))
    }, [])

    const close = useCallback((): void => {
        currentRef.current = null
        setPopup((prev) => (prev.open || prev.items.length > 0 ? { ...CLOSED_POPUP } : prev))
    }, [])

    const reposition = useCallback((): void => {
        if (!popupRef.current.open) return
        const el = elRef.current
        if (el === null) return
        const { scale, popupEl } = optionsRef.current
        const anchor = measureCursorAnchor(el, scale?.() ?? 1)
        const node = popupEl?.() ?? null
        const placed = placePopupInViewport({
            anchor,
            popupWidth: node?.offsetWidth ?? 0,
            popupHeight: node?.offsetHeight ?? 0,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
        })
        patch({ top: placed.top, left: placed.left })
    }, [patch])

    /**
     * 按当前 DOM 值与光标重算浮层态。openAllowed=false（光标移动跟踪）时不
     * 主动开；full=true（Ctrl+Space）旁路 partial 前缀过滤。
     */
    const recompute = useCallback(
        (openAllowed: boolean, full = false): void => {
            const { enabled, resolve } = optionsRef.current
            if (!enabled()) {
                close()
                return
            }
            const node = elRef.current
            if (node === null) {
                close()
                return
            }
            const value = node.value
            const cursor = node.selectionStart ?? value.length
            const fragment = expressionFragmentAtCursor(scanExpressionFragments(value), cursor)
            if (fragment === null) {
                close() // 光标离开片段（含输入 }} 后）→ 关闭
                return
            }
            // expr = 片段内容的光标前缀（phpTrim 六字符集同源）——调用片段的
            // 编辑位常在中段（date(row.x, '|'），参数位建议按光标处槽位路由；
            // 尾部输入位与整段 expr 全等，路径面零回归。光标落在外壳区时钳到
            // 内容区终点——外壳字符不入 expr
            const contentEnd = fragment.kind === 'open' ? fragment.end : fragment.end - 2
            const result = resolve(phpTrim(value.slice(fragment.start + 2, Math.min(cursor, contentEnd))))
            if (result === null) {
                close()
                return
            }
            const shown = full
                ? result.candidates
                : result.candidates.filter((item) => (item.filterKey ?? item.segment).startsWith(result.partial))
            // 候选空即关闭
            if (shown.length === 0) {
                close()
                return
            }
            currentRef.current = { fragment, partial: result.partial, cursor }
            if (!popupRef.current.open && !openAllowed) return
            patch({ items: shown, activeIndex: 0, open: true })
            // 首开浮层提交渲染后才挂载，此刻量不到宽——补钳位收口在 layout
            // effect（popup.open 翻真后的下一拍）；已开刷新路径元素在场，下方
            // 同步收口已生效，补跑幂等
            reposition()
        },
        [close, patch, reposition],
    )

    const accept = useCallback(
        (index?: number): void => {
            const node = elRef.current
            const current = currentRef.current
            if (!popupRef.current.open || composingRef.current || node === null || current === null) return
            const item = popupRef.current.items[index ?? popupRef.current.activeIndex]
            if (item === undefined) return
            const applied = applyCompletion(node.value, current.fragment, current.cursor, current.partial, item)
            if (applied === null) {
                close() // 值与浮层状态漂移：手术拒绝，安全收口
                return
            }
            node.value = applied.value
            node.setSelectionRange(applied.cursor, applied.cursor)
            // 与手工输入同路：替换走既有 input（实时合步）+ change（收口一步历史）
            node.dispatchEvent(new Event('input', { bubbles: true }))
            node.dispatchEvent(new Event('change', { bubbles: true }))
            close()
        },
        [close],
    )

    /* ---- 自动配对 ---- */

    /** 配对门（缺省回落 enabled） */
    function pairingOn(): boolean {
        const { pairing, enabled } = optionsRef.current
        return pairing !== undefined ? pairing() : enabled()
    }

    /** 配对系键位的公共前置：宿主在场 + 光标折叠；返回光标位或 null */
    function collapsedCursor(node: HTMLTextAreaElement | HTMLInputElement): number | null {
        const cursor = node.selectionStart
        if (cursor === null || cursor !== node.selectionEnd) return null
        return cursor
    }

    /** 配对再入闸：补对/删对派发的 input 会同步重入 onInput，置位期间不再判配 */
    const pairingDispatchRef = useRef(false)

    /**
     * `{{` 自动配对：input 恰以 `{{` 收尾（键入第二个 `{` 落定）时补出 `}}`、
     * 光标回移片段内。只认键入插入——inputType 白名单 insertText（合成落定/
     * paste/拖放/自动替换各有专名不配），未带类型（程序派发/退化事件，含空串）
     * 视同键入；合成期与 isComposing 已在 onInput 入口短路。光标之后串内已有
     * `}}` 时不配——防连打第三个 `{` 撞成不均衡串。补出文本只派发 input。
     */
    function autoPairOnBraces(event: Event): void {
        if (pairingDispatchRef.current || !pairingOn()) return
        const node = elRef.current
        if (node === null) return
        const inputType = (event as InputEvent).inputType
        if (inputType !== undefined && inputType !== '' && inputType !== 'insertText') return
        const cursor = collapsedCursor(node)
        if (cursor === null || cursor < 2) return
        const value = node.value
        if (!value.startsWith('{{', cursor - 2)) return
        if (value.includes('}}', cursor)) return
        pairingDispatchRef.current = true
        node.value = `${value.slice(0, cursor)}}}${value.slice(cursor)}`
        node.setSelectionRange(cursor, cursor)
        node.dispatchEvent(new Event('input', { bubbles: true }))
        pairingDispatchRef.current = false
    }

    /**
     * 空片段退格整对删除：光标夹在 `{{}}` 中间时退格删整对。删对同样置再入闸
     * ——删除产物若恰以 `{{` 收尾，重入不得立刻再配。返回是否已拦截。
     */
    function unpairOnBackspace(event: KeyboardEvent): boolean {
        if (!pairingOn()) return false
        const node = elRef.current
        if (node === null) return false
        const cursor = collapsedCursor(node)
        if (cursor === null || cursor < 2) return false
        const value = node.value
        if (!value.startsWith('{{', cursor - 2) || !value.startsWith('}}', cursor)) return false
        event.preventDefault()
        pairingDispatchRef.current = true
        node.value = value.slice(0, cursor - 2) + value.slice(cursor + 2)
        node.setSelectionRange(cursor - 2, cursor - 2)
        node.dispatchEvent(new Event('input', { bubbles: true }))
        pairingDispatchRef.current = false
        return true
    }

    /**
     * `}` 越过不重复（编辑器惯例）：下一字符已是 `}` 时键入不重复插入、光标
     * 越过。文本零变化故零派发；光标出片段经 recompute 跟踪路径收口。
     */
    function skipCloseBrace(event: KeyboardEvent): boolean {
        if (!pairingOn()) return false
        const node = elRef.current
        if (node === null) return false
        const cursor = collapsedCursor(node)
        if (cursor === null) return false
        if (node.value[cursor] !== '}') return false
        event.preventDefault()
        node.setSelectionRange(cursor + 1, cursor + 1)
        recompute(false)
        return true
    }

    /* ---- 事件处理（IME 守卫在各入口最前沿）---- */

    function onInput(event: Event): void {
        if (composingRef.current || (event as InputEvent).isComposing) return
        autoPairOnBraces(event)
        recompute(true)
    }

    function onCompositionStart(): void {
        composingRef.current = true
    }

    function onCompositionEnd(): void {
        composingRef.current = false
        recompute(true) // 合成文本落定后按新值刷新
    }

    function guarded(event: KeyboardEvent): boolean {
        return composingRef.current || event.isComposing || event.keyCode === 229
    }

    function onKeydown(event: KeyboardEvent): void {
        if (guarded(event)) return
        if (event.key === ' ' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            recompute(true, true)
            return
        }
        // 配对系键位先于浮层导航：空片段退格删对 / } 越过不依赖浮层开合
        if (event.key === 'Backspace' && unpairOnBackspace(event)) return
        if (event.key === '}' && skipCloseBrace(event)) return
        if (!popupRef.current.open) return
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const count = popupRef.current.items.length
            if (count > 0) {
                const step = event.key === 'ArrowDown' ? 1 : count - 1
                patch({ activeIndex: (popupRef.current.activeIndex + step) % count })
            }
            return
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault()
            accept()
            return
        }
        if (event.key === 'Escape') {
            event.preventDefault()
            close()
        }
    }

    function onKeyup(event: KeyboardEvent): void {
        if (!popupRef.current.open || guarded(event)) return
        if (CURSOR_MOVE_KEYS.includes(event.key)) recompute(false)
    }

    function onClick(): void {
        if (!composingRef.current) recompute(false)
    }

    function onBlur(): void {
        close()
    }

    /** 点外关闭（bubble 相；浮层根拦 mousedown 自拦；宿主内点击归光标判定） */
    function onDocMousedown(event: MouseEvent): void {
        if (!popupRef.current.open || event.target === elRef.current) return
        close()
    }

    function onViewportChange(): void {
        reposition()
    }

    /** 宿主换绑（ref 回调入口；同一节点重复进入幂等） */
    const targetRef = useCallback(
        (node: HTMLTextAreaElement | HTMLInputElement | null): void => {
            const el = elRef.current
            if (el === node) return
            if (el !== null) unbind(el)
            elRef.current = node
            if (node !== null) bind(node)
        },
        // 绑定表以处理器闭包为准：处理器读 elRef/optionsRef/popupRef（latest），
        // 不依赖渲染期值，监听器生命周期全程零重绑
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [],
    )

    /** 事件表：bind/unbind 单一事实源（键盘处理器参数收窄，入表时擦除） */
    const LISTENERS: readonly (readonly [string, EventListener])[] = [
        ['input', onInput],
        ['keydown', onKeydown as EventListener],
        ['keyup', onKeyup as EventListener],
        ['click', onClick],
        ['blur', onBlur],
        ['compositionstart', onCompositionStart],
        ['compositionend', onCompositionEnd],
    ]

    function bind(node: HTMLElement): void {
        for (const [type, listener] of LISTENERS) node.addEventListener(type, listener)
    }

    function unbind(node: HTMLElement): void {
        for (const [type, listener] of LISTENERS) node.removeEventListener(type, listener)
    }

    // 文档/视口级监听随组件生命周期挂卸（卸载含宿主换绑未达的兜底卸绑）
    useEffect(() => {
        document.addEventListener('mousedown', onDocMousedown)
        window.addEventListener('scroll', onViewportChange, true)
        window.addEventListener('resize', onViewportChange)
        return () => {
            const el = elRef.current
            if (el !== null) unbind(el)
            elRef.current = null
            document.removeEventListener('mousedown', onDocMousedown)
            window.removeEventListener('scroll', onViewportChange, true)
            window.removeEventListener('resize', onViewportChange)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // 首开浮层补量：popup.open 翻真后的提交渲染即量宽收口（popupEl 已挂载）
    useLayoutEffect(() => {
        if (popup.open) reposition()
    }, [popup.open, reposition])

    // enabled 切 false 即关（vue 版 watch(enabled → close) 的镜像）：模式段切
    // 静态等路径无输入事件，靠渲染期快照翻转收口
    const wasEnabledRef = useRef(options.enabled())
    useEffect(() => {
        const now = optionsRef.current.enabled()
        if (!now && wasEnabledRef.current) close()
        wasEnabledRef.current = now
    })

    return { popup, accept, targetRef }
}
