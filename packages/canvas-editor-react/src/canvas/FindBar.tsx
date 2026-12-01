/**
 * FindBar：画布顶部居中浮动查找条（工票 20261201-fee5，vue 包 canvas/FindBar.vue
 * 同源镜像；canvas-web-find-replace 工单 03，spec 决策 5）。
 *
 * - 渲染在 CanvasSurface 宿主内（与两层 canvas 同一定位上下文，ContextMenu 同位
 *   先例），自带主题令牌块不依赖宿主接线；开合随内核查找会话（ui.find.open——⌘F
 *   经 useShortcuts 桥 → 内核 findReplace → beginFind，本组件只做会话态的响应式
 *   呈现，Esc 关闭归本组件调 closeFind）；
 * - 输入即扫：两输入直写内核（setFindQuery/setFindReplacement，受控值 = 内核口
 *   快照，无本地副本），命中列表派生不驻留（useFindSession 快照投影），计数
 *   「第 x/N 处」随派生与游标联动，全部替换后「已替换 N 处」瞬时反馈（查询词
 *   变更或关闭即清）；
 * - Enter=下一处 / Shift+Enter=上一处（两输入一致）；导航 = setFindCursor +
 *   setSelection + panToBox 视口跟随（保 zoom 出视才动——内核 panToBox 语义）；
 *   替换成功后跟随新当前命中（内核游标原地指向下一处）；
 * - 重复 ⌘F 重新聚焦查询框：仅当焦点不在输入框（editableTarget 让路口径——焦点
 *   在输入框/按钮时整组让路给浏览器，桥的窗口监听已短路）。聚焦监听挂 window、
 *   open 门卫，组件卸载即摘；
 * - Esc 两路关闭：输入框内由本组件键面直关；焦点漂出输入框（点画布等）由
 *   CanvasSurface 窗口级 Escape 监听转发 close（ContextMenu 同款浮层协议）。✕
 *   关闭钮：条上常驻鼠标出口，与 Esc 同走 close（closeFind + 替换反馈清空）；
 * - 可用态按命中数与游标裁剪：无命中四钮全禁；首处禁上一处、末处禁下一处。
 *   文本编辑态点按钮先经 textarea blur 提交（既有漏斗，无新语义）。
 */
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'

import type { EditorSession } from '@hankchen/canvas-editor'

import { isEditableEventTarget } from '../shared/editableTarget'
import { PanelIcon } from '../shared/PanelIcon'
import { useFindSession } from './useFindSession'
import './findBar.css'

export interface FindBarHandle {
    /** 表面组件转发关闭路径（CanvasSurface 窗口级 Escape 协议：焦点已漂出输入框
     *  时 Esc 经窗口监听到达这里） */
    close(): void
}

export interface FindBarProps {
    editor: EditorSession
    /** 表面组件持有的关闭 handle（React 19 ref 即 prop） */
    ref?: Ref<FindBarHandle>
}

export function FindBar({ editor, ref }: FindBarProps): ReactNode {
    const { open, query, replacement, matches, cursor } = useFindSession(editor)

    const queryInputRef = useRef<HTMLInputElement | null>(null)
    /** 全部替换的瞬时反馈（已替换 N 处）；查询词变更或关闭即清 */
    const [replacedNote, setReplacedNote] = useState<string | null>(null)

    /** 计数文案：空 query 留空（初态空转）、未命中「无结果」、其余「第 x/N 处」 */
    const total = matches.length
    const count = total === 0 ? (query === '' ? '' : '无结果') : `第 ${cursor + 1}/${total} 处`

    const canNav = total > 0
    const canPrev = canNav && cursor > 0
    const canNext = canNav && cursor < total - 1

    // 导航/替换的即时路径读内核现值（派生口现算）：替换后的跟随发生在通知同帧，
    // React 快照要等重渲染才刷新——内核游标已原地指向下一处，直接读它不读快照
    // （渲染面计数仍走 useFindSession 快照，两不相干）

    /** 导航视口跟随：当前命中选中 + 保 zoom 平移入视（盒在视内不动） */
    const followHit = useCallback(
        (index: number): void => {
            const hit = editor.listFindMatches()[index]
            if (!hit) return
            editor.setSelection(hit.path)
            const box = editor.layerBoxAt(hit.path)
            if (box) editor.panToBox(box)
        },
        [editor],
    )

    const nav = useCallback(
        (delta: number): void => {
            const total = editor.listFindMatches().length
            if (total === 0) return
            const next = Math.min(Math.max(editor.findCursor + delta, 0), total - 1)
            editor.setFindCursor(next)
            followHit(next)
        },
        [editor, followHit],
    )

    /** 替换当前处：内核游标原地指向下一处（派生列表被替换处缩一位），跟随之 */
    const onReplace = useCallback((): void => {
        if (!editor.replaceOne()) return
        followHit(editor.findCursor)
    }, [editor, followHit])

    /** 全部替换：单事务一步历史；应用处数进瞬时反馈 */
    const onReplaceAll = useCallback((): void => {
        const applied = editor.replaceAll()
        if (applied === 0) return
        setReplacedNote(`已替换 ${applied} 处`)
        followHit(editor.findCursor)
    }, [editor, followHit])

    const close = useCallback((): void => {
        editor.closeFind()
        setReplacedNote(null)
    }, [editor])

    // 表面组件转发关闭 handle
    useImperativeHandle(ref, () => ({ close }))

    /** 输入框键面：IME 合成中放行（候选窗里按 Enter/Esc 只操作候选）；Esc 关闭、
     *  Enter/Shift+Enter 导航（两输入一致） */
    function onKeydown(e: React.KeyboardEvent<HTMLInputElement>): void {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
        if (e.key === 'Escape') {
            e.preventDefault()
            close()
            return
        }
        if (e.key === 'Enter') {
            e.preventDefault()
            nav(e.shiftKey ? -1 : 1)
        }
    }

    // 开条即聚焦查询框（⌘F 的查找意图；已开态挂载同门）。preventScroll 不拽动页面。
    useEffect(() => {
        if (open) queryInputRef.current?.focus({ preventScroll: true })
    }, [open])

    // 重复 ⌘F 重新聚焦：会话已开时内核 beginFind 值等短路零通知，聚焦语义归面板
    // ——仅当焦点不在输入框（焦点在输入框/按钮时整组让路给浏览器，与桥分类器
    // editableTarget 同一口径，本监听不拦默认行为）。
    const openRef = useRef(open)
    openRef.current = open
    useEffect(() => {
        function onWindowKeydown(e: KeyboardEvent): void {
            if (!openRef.current) return
            // key 小写归一（内核分类器同口径）：大写锁定时 'f' 是 'F'，不归一则重聚焦失效
            if (e.key.toLowerCase() !== 'f' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
            if (isEditableEventTarget(e.target)) return
            queryInputRef.current?.focus({ preventScroll: true })
        }
        window.addEventListener('keydown', onWindowKeydown)
        return () => window.removeEventListener('keydown', onWindowKeydown)
    }, [])

    // 查询词变更（输入/替换后重扫）即撤上一次的替换计数反馈
    useEffect(() => {
        setReplacedNote((current) => (current === null ? current : null))
    }, [query])

    if (!open) return null

    return (
        <div
            className="cn-find-bar"
            data-find-bar
            role="search"
            aria-label="查找替换"
            onPointerDown={(event) => event.stopPropagation()}
        >
            <input
                ref={queryInputRef}
                className="cn-find-bar__input"
                data-find-query
                type="text"
                value={query}
                placeholder="查找"
                aria-label="查找"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => editor.setFindQuery(event.target.value)}
                onKeyDown={onKeydown}
            />
            <input
                className="cn-find-bar__input"
                data-find-replace
                type="text"
                value={replacement}
                placeholder="替换"
                aria-label="替换"
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => editor.setFindReplacement(event.target.value)}
                onKeyDown={onKeydown}
            />
            <span className="cn-find-bar__count" data-find-count>{count}</span>
            {replacedNote !== null && (
                <span className="cn-find-bar__note" data-find-note>{replacedNote}</span>
            )}
            <button
                type="button"
                className="cn-find-bar__key"
                data-find-prev
                disabled={!canPrev}
                title="上一处（Shift+Enter）"
                aria-label="上一处"
                onClick={() => nav(-1)}
            >
                <PanelIcon icon={ChevronUp} />
            </button>
            <button
                type="button"
                className="cn-find-bar__key"
                data-find-next
                disabled={!canNext}
                title="下一处（Enter）"
                aria-label="下一处"
                onClick={() => nav(1)}
            >
                <PanelIcon icon={ChevronDown} />
            </button>
            <button
                type="button"
                className="cn-find-bar__action"
                data-find-replace-one
                disabled={!canNav}
                title="替换当前处"
                onClick={onReplace}
            >
                替换
            </button>
            <button
                type="button"
                className="cn-find-bar__action"
                data-find-replace-all
                disabled={!canNav}
                title="全部替换"
                onClick={onReplaceAll}
            >
                全部替换
            </button>
            <button
                type="button"
                className="cn-find-bar__key"
                data-find-close
                title="关闭（Esc）"
                aria-label="关闭查找替换"
                onClick={close}
            >
                <PanelIcon icon={X} />
            </button>
        </div>
    )
}
