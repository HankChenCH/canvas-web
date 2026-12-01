/**
 * useTextEditing：文本编辑会话的切片桥（工票 20261201-fee5 AC2，vue 包
 * canvas/useTextEditing.ts 同源镜像；工单 11/内容类型 pill/edit-overlay-toolbar
 * 工单 03/04 家法）。React 接线形态：ui.editing 会话切片经 useSyncExternalStore
 * 一次订阅一快照；会话期文档写（样式/几何权威写不改会话身份）经 doc 版本计数
 * 第二反应锚驱动重渲染——layout 每渲染现算（ADR 0019 布局现算），键入零文档
 * 变更则版本不动、布局与纵向锚点天然稳定不跳。
 *
 * - 呈现换算：textarea 以「场景字号/盒尺寸占位 + CSS transform scale(zoom)」定位
 *   ——字号视觉恒定（excalidraw textWysiwyg 同款），缩放中元素不重建、光标不丢；
 *   对位用与内容层同一呈现视口（snapViewportToPhysicalPixels，相机/物理像素对齐）；
 *   纵向按 CSS 行盒模型折算内核的首行绘制锚点（锚点语义随 verticalAlign = 字形盒
 *   顶/心/底，与渲染端基线消化同源），enter/exit 不跳变；
 * - 工具条换算（ADR 0019）：屏幕恒定尺寸——屏幕坐标定位、无 scale 变换，锚点取
 *   图层框上缘中点的屏幕折算点（与 textarea 的场景像素换算系分叉，浮层定位两套
 *   并存）；上缘放不下整条翻框下缘、水平钳制画布视口（内核 surfaceSize 权威值 +
 *   宿主 RO 跟随；工具条尺寸经 offsetWidth/Height 实测 + RO 跟随）；诊断条等标签
 *   类浮示挂工具条左端外侧（背离图层盒一侧，翻转随动）。换算纯函数
 *   （computeToolbarFrame/toolbarStyleFor/toolbarTagStyleFor/textAreaStyleFor）
 *   模块级直出供单测（不进 barrel——出口面对等清单与 vue 包同面）；
 * - 提交漏斗：四条退出路径（Esc / Ctrl+Enter / blur / 点画布他处）全部收拢到
 *   commitNow → 内核 commitTextEdit（一次退出恰一步历史）；
 * - IME 守卫全分支：键盘分支由绑定层按 isComposing/keyCode 229 拦截；blur 与
 *   画布点按等非键盘分支若在合成中触发，提交意图暂存到 compositionend 再落；
 * - blur 走延迟提交：外部指针交互引发的 blur 被豁免（点面板调样式不误提交），
 *   焦点落回 textarea 则取消（窗口捕获阶段 pointerdown 标记豁免、pointerup 恢复）；
 * - 豁免集：ownsEventTarget 收 textarea + 整条工具条两目标；setExpressionMode 仅
 *   翻会话标志（零文档变更零历史步）；窗口指针桥对工具条目标置 blur 豁免；
 * - 工具条样式段权威写：updateStyleField 与面板 commit 的 spec 分支同门
 *   （updateSpec + `sel:path:key` mergeKey + final 收口），新层样式槽随权威写自动
 *   捕获。
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'

import {
    canvasFontCssFamily,
    snapViewportToPhysicalPixels,
    type EditorSession,
    type LayerPath,
    type Size,
    type TextEditLayout,
    type Viewport,
} from '@hankchen/canvas-editor'

import { useDpr } from './useDpr'
import { useViewport } from '../shared/useViewport'
import { selectionFieldMergeKey } from '../shared/mergeKey'

export interface TextEditingHosts {
    /** 编辑中的 textarea（提交漏斗从这里取 live 文本；内核无 DOM） */
    getTextarea: () => HTMLTextAreaElement | null
    /** 画布表面宿主元素（区分「画布内点按」与「面板/工具栏等外部交互」） */
    getHost: () => HTMLElement | null
    /**
     * 编辑浮层工具条根元素（可选）：与 textarea 同入豁免集——工具条点击不得触发
     * 表面组件 pointerdown 的 commitNow/点选/拖动路径；也是屏幕恒定尺寸的实测面
     * （offsetWidth/Height + RO 跟随，翻转/钳制/居中都吃它）
     */
    getToolbar?: () => HTMLElement | null
}

export interface TextEditingBinding {
    /** 编辑中的图层路径；null = 非编辑态 */
    editing: LayerPath | null
    /** 编辑层的布局描述（内核查询，路径失效为 null） */
    layout: TextEditLayout | null
    /**
     * 草稿接管序号：旁门内容写（查找替换等程序化写）命中编辑层时内核递增，绑定
     * 层据此全量替换 textarea 草稿为文档新值并刷新表达式诊断（pill 翻标志不递增，
     * 草稿不动）。未接管过为 undefined。
     */
    draftSeq: number | undefined
    /** textarea 内联样式（随相机/dpr 实时跟随；字号视觉恒定） */
    style: CSSProperties | null
    /**
     * 编辑浮层工具条内联样式：屏幕恒定尺寸系——屏幕坐标 left/top 直接定位、无
     * scale 变换；上缘放不下整条翻框下缘、水平钳制画布视口；null = 非编辑态
     */
    toolbarStyle: CSSProperties | null
    /**
     * 工具条标签类浮示锚点内联样式：挂工具条左端外侧、背离图层盒一侧（工具条在
     * 上挂其上方，翻下随翻下方；表达式语法诊断条消费面），与工具条同屏幕恒定系；
     * null = 非编辑态
     */
    toolbarTagStyle: CSSProperties | null
    /**
     * 呈现缩放（snapViewportToPhysicalPixels 后的 zoom）：补全锚点测量的 scale
     * 消费面——画布 textarea 整体在 transform: scale(zoom) 系
     */
    scale: number
    /** 输入法合成中（compositionstart→end）；绑定层经 setComposing 汇报 */
    composing: boolean
    /** 合成状态汇报（textarea 的 compositionstart/end 转发进来） */
    setComposing(value: boolean): void
    /** 双击入口：场景点命中 TextLayer 才进入编辑（内核校验类型） */
    beginAt(sceneX: number, sceneY: number): boolean
    /** 路径入口：已知路径直接进入编辑（画拉建层自动进编辑；内核校验 TextLayer 与会话幂等） */
    beginTextEdit(path: LayerPath): boolean
    /** 立即提交（Esc / Ctrl+Enter / 画布点按路径）；合成中暂存到 compositionend */
    commitNow(): void
    /**
     * 内容类型切换：仅翻会话标志（ui.editing.expression 原位翻转，零文档变更零
     * 历史步）；非编辑态或目标即现态零操作
     */
    setExpressionMode(expression: boolean): void
    /**
     * 工具条样式段权威写：与属性面板同门——updateSpec + `sel:path:key` mergeKey，
     * 连续操作合并一步历史；final = 收口（closeMerge）。新层样式槽随权威写在内核
     * updateSpec 漏斗自动捕获。非编辑态零操作。
     */
    updateStyleField(key: readonly string[], value: unknown, final: boolean): void
    /** blur 延迟提交：外部指针交互豁免、焦点落回取消（语义见模块头注释） */
    armBlurCommit(): void
    /** 编辑态查询：目标是否属于编辑中的 textarea 或整条工具条（表面组件的指针分流用） */
    ownsEventTarget(target: EventTarget | null): boolean
}

/** 字形盒高度缓存（font|fontSize → fontBoundingBox 高）：style 每渲染重算不重复 measure */
const fontBoxHeightCache = new Map<string, number>()

/**
 * 首行字形盒高（fontBoundingBox ascent+descent 之和）：与 canvas 渲染后端同一
 * metrics 口径，供 CSS 行盒模型的半行距折算。度量不可用（无 2D 上下文/异常）时
 * 回落 1.2em（行高系数缺省同款）。
 */
function fontBoxHeight(font: string, fontSize: number): number {
    const key = `${font}|${fontSize}`
    const cached = fontBoxHeightCache.get(key)
    if (cached !== undefined) return cached
    let height = fontSize * 1.2
    try {
        const ctx = document.createElement('canvas').getContext('2d')
        if (ctx) {
            ctx.font = `${fontSize}px ${canvasFontCssFamily(font)}`
            const metrics = ctx.measureText('字')
            const measured =
                (metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent) +
                (metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent)
            if (measured > 0) height = measured
        }
    } catch {
        // 度量失败走回落值
    }
    fontBoxHeightCache.set(key, height)
    return height
}

/**
 * 纵向内边距：把内核的首行绘制锚点（verticalAnchorY，语义随 verticalAlign =
 * canvas 渲染的字形盒顶/心/底）折算成 CSS padding-top。CSS 首行字形盒相对行盒
 * 顶偏移半行距 (LH−FH)/2（FH = fontBoundingBox 高，与渲染端同 metrics），故：
 *   top:    字形盒顶 = padding + (LH−FH)/2      = 锚点 → padding = 锚点 − (LH−FH)/2
 *   center: 字形盒心 = padding + LH/2           = 锚点 → padding = 锚点 − LH/2
 *   bottom: 字形盒底 = padding + (LH+FH)/2      = 锚点 → padding = 锚点 − (LH+FH)/2
 * 其余取值归 top（与渲染端未知取值归 top 同门）；CSS padding 非负，负值钳 0。
 */
function verticalPadding(l: TextEditLayout): CSSProperties {
    const anchor = l.padding.top + l.verticalAnchorY
    const lh = l.lineHeightPx
    const fh = fontBoxHeight(l.font, l.fontSize)
    let paddingTop: number
    if (l.verticalAlign === 'center') paddingTop = anchor - lh / 2
    else if (l.verticalAlign === 'bottom') paddingTop = anchor - (lh + fh) / 2
    else paddingTop = anchor - (lh - fh) / 2
    return {
        paddingTop: `${Math.max(0, paddingTop)}px`,
        paddingRight: `${l.padding.right}px`,
        paddingBottom: `${l.padding.bottom}px`,
        paddingLeft: `${l.padding.left}px`,
    }
}

/** 场景点 → 呈现屏幕像素（screen = (scene − cam) × zoom，呈现视口口径） */
function sceneToScreen(presented: Viewport, sceneX: number, sceneY: number): { left: number; top: number; zoom: number } {
    const { x: camX, y: camY, zoom } = presented
    return { left: (sceneX - camX) * zoom, top: (sceneY - camY) * zoom, zoom }
}

/** textarea 内联样式（纯换算）：translate 折算屏幕像素，scale 补缩放（transform-origin 0 0）；盒尺寸/字号/行高/内边距保持场景像素，随 transform 一起缩放。null = 非编辑态 */
export function textAreaStyleFor(layout: TextEditLayout | null, presented: Viewport): CSSProperties | null {
    if (!layout) return null
    const { left, top, zoom } = sceneToScreen(presented, layout.box.x, layout.box.y)
    return {
        transform: `translate(${left}px, ${top}px) scale(${zoom})`,
        transformOrigin: '0 0',
        width: `${layout.box.width}px`,
        height: `${layout.box.height}px`,
        color: layout.fontColor,
        fontFamily: canvasFontCssFamily(layout.font),
        fontSize: `${layout.fontSize}px`,
        lineHeight: `${layout.lineHeightPx}px`,
        ...verticalPadding(layout),
        textAlign: layout.horizontalAlign,
        // autowrap = 浏览器软换行（断行允许与预览不同）；否则单行 pre
        whiteSpace: layout.autowrap ? 'pre-wrap' : 'pre',
    }
}

/** 工具条悬挂间隙：锚点/框缘与工具条边缘之间的屏幕像素。标签浮示与工具条之间取同值 */
const TOOLBAR_GAP_PX = 4

/** 工具条框位（屏幕恒定系的全部几何）：锚点 = 图层框上缘中点折算屏幕像素；上缘
 *  放不下整条（锚点上方空间 < 间隙 + 条高）翻框下缘悬挂；水平以锚点居中后钳制
 *  画布视口（视口窄于工具条钳 0）。缩放只折算锚点，条尺寸恒定（无 scale 变换）。 */
export interface ToolbarFrame {
    left: number
    top: number
    height: number
    flipped: boolean
}

export function computeToolbarFrame(
    layout: TextEditLayout | null,
    presented: Viewport,
    toolbarSize: Size,
    surfaceSize: Size,
): ToolbarFrame | null {
    if (!layout) return null
    const { width, height } = toolbarSize
    const anchorTop = sceneToScreen(presented, layout.box.x + layout.box.width / 2, layout.box.y)
    const anchorBottom = sceneToScreen(presented, layout.box.x + layout.box.width / 2, layout.box.y + layout.box.height)
    const flipped = anchorTop.top - TOOLBAR_GAP_PX - height < 0
    const top = flipped ? anchorBottom.top + TOOLBAR_GAP_PX : anchorTop.top - TOOLBAR_GAP_PX - height
    const left = Math.min(Math.max(anchorTop.left - width / 2, 0), Math.max(0, surfaceSize.width - width))
    return { left, top, height, flipped }
}

/** 工具条定位样式：屏幕坐标直接定位、零变换（尺寸恒定的换算面）。null = 非编辑态 */
export function toolbarStyleFor(frame: ToolbarFrame | null): CSSProperties | null {
    if (!frame) return null
    return { left: `${frame.left}px`, top: `${frame.top}px` }
}

/**
 * 标签类浮示（语法诊断条等）锚定样式：挂工具条左端、背离图层盒一侧——工具条
 * 在上挂其上方（translateY(-100%) 把自身底边对到工具条上缘上方），翻下随翻
 * 下方；水平与工具条左端对齐（工具条已钳制，条随之在场内）。null = 非编辑态
 */
export function toolbarTagStyleFor(frame: ToolbarFrame | null): CSSProperties | null {
    if (!frame) return null
    return frame.flipped
        ? { left: `${frame.left}px`, top: `${frame.top + frame.height + TOOLBAR_GAP_PX}px` }
        : { left: `${frame.left}px`, top: `${frame.top - TOOLBAR_GAP_PX}px`, transform: 'translateY(-100%)' }
}

export function useTextEditing(editor: EditorSession, hosts: TextEditingHosts): TextEditingBinding {
    const hostsRef = useRef(hosts)
    hostsRef.current = hosts

    // 会话切片（镜像整个会话对象，不只 path）：ui.editing 分支为反应锚（pill 切换
    // = 原位换新对象驱动 layout 重算）；doc 分支一并订阅——openDocument 清会话只发
    // doc 通知（store 契约注记），漏读会悬挂旧会话
    const subscribeSession = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'editing')) {
                    onStoreChange()
                }
            }),
        [editor],
    )
    const session = useSyncExternalStore(subscribeSession, () => editor.store.ui.editing)

    // doc 版本计数（第二反应锚）：会话期文档写（面板/工具条样式与几何权威写、查找
    // 替换等）不改会话对象身份，会话切片感知不到——layout 需要它感知「文档变了」。
    // 计数住 ref（快照稳定：只在 doc 通知时递增），useSyncExternalStore 只做重渲染
    // 触发面。键入零文档变更 → 版本不动 → 布局与纵向锚点天然稳定不跳（live 文本只
    // 住 textarea 草稿不落文档）
    const docVersionRef = useRef(0)
    const subscribeDocVersion = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope !== 'doc') return
                docVersionRef.current += 1
                onStoreChange()
            }),
        [editor],
    )
    useSyncExternalStore(subscribeDocVersion, () => docVersionRef.current)

    const editing = session?.path ?? null
    const dpr = useDpr()
    const viewport = useViewport(editor)
    const presented = snapViewportToPhysicalPixels(viewport, dpr)

    const layout = session ? editor.textEditLayout(session.path) : null

    // ---- 屏幕恒定尺寸的尺寸输入（两套换算系分叉的量测面） ----

    /** 画布视口尺寸（水平钳制的右界）：内核 surfaceSize 权威值 + 宿主 RO 跟随 */
    const [surfaceSize, setSurfaceSize] = useState<Size>({ width: 0, height: 0 })
    /** 工具条实测尺寸（翻转/钳制/水平居中的输入）：根元素 offsetWidth/Height 实测 */
    const [toolbarSize, setToolbarSize] = useState<Size>({ width: 0, height: 0 })

    // 会话开始时同步画布视口权威值（真实装配里 CanvasSurface 在装配 effect 同步，
    // 子组件挂载时读太早）
    useEffect(() => {
        if (editing === null) return
        const size = editor.getSurfaceSize()
        setSurfaceSize((prev) => (prev.width === size.width && prev.height === size.height ? prev : { width: size.width, height: size.height }))
    }, [editor, editing])

    // 工具条实测与 RO 跟随：元素身份变化（编辑会话开合）才重挂；尺寸随内容变化与
    // 宿主 resize 实时跟随。无依赖 effect 每渲染跑（ref 回调挂上不触发重渲染——
    // React 19 只改 ref cleanup 返回形态；这里的重渲染由会话/文档切片驱动，工具条
    // 挂载发生在同一提交内，effect 即见新元素）。jsdom 无布局也无 RO 回调：显式
    // 量测是测试桩（原型 getter）的消费面。
    const toolbarElRef = useRef<HTMLElement | null>(null)
    const toolbarObserverRef = useRef<ResizeObserver | null>(null)
    useEffect(() => {
        const el = hostsRef.current.getToolbar?.() ?? null
        if (el === toolbarElRef.current) return
        toolbarElRef.current = el
        toolbarObserverRef.current?.disconnect()
        toolbarObserverRef.current = null
        if (el === null) {
            setToolbarSize((prev) => (prev.width === 0 && prev.height === 0 ? prev : { width: 0, height: 0 }))
            return
        }
        const measure = (): void => setToolbarSize({ width: el.offsetWidth, height: el.offsetHeight })
        measure()
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(measure)
            observer.observe(el)
            toolbarObserverRef.current = observer
        }
    })
    useEffect(
        () => () => {
            toolbarObserverRef.current?.disconnect()
            toolbarObserverRef.current = null
        },
        [],
    )

    // 宿主自身盒即画布视口（overlay 根 inset:0 同盒）：RO 跟随宿主 resize（编辑中
    // 改窗口），DOM 读自足于内核值的同步时序（CanvasSurface 的 RO 与本 RO 回调次序
    // 不定）
    useEffect(() => {
        const host = hostsRef.current.getHost()
        if (host === null || typeof ResizeObserver !== 'function') return
        const observer = new ResizeObserver(() => {
            setSurfaceSize({ width: host.clientWidth, height: host.clientHeight })
        })
        observer.observe(host)
        return () => observer.disconnect()
    }, [])

    const toolbarFrame = computeToolbarFrame(layout, presented, toolbarSize, surfaceSize)

    // ---- 提交漏斗与 blur 延迟提交 ----

    const composingRef = useRef(false)
    const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const suppressNextBlurRef = useRef(false)
    /** 合成中收到的提交意图（canvas 点按/blur 延迟）：compositionend 再落 */
    const pendingCommitRef = useRef(false)

    const cancelBlurCommit = useCallback((): void => {
        if (blurTimerRef.current !== null) clearTimeout(blurTimerRef.current)
        blurTimerRef.current = null
    }, [])

    const doCommit = useCallback((): void => {
        editor.commitTextEdit(hostsRef.current.getTextarea()?.value ?? '')
    }, [editor])

    const commitNow = useCallback((): void => {
        cancelBlurCommit()
        // 合成中（候选窗开着）：不吞预编辑串，意图暂存到 compositionend 落
        if (composingRef.current) {
            pendingCommitRef.current = true
            return
        }
        doCommit()
    }, [cancelBlurCommit, doCommit])

    const setComposing = useCallback(
        (value: boolean): void => {
            composingRef.current = value
            if (!value && pendingCommitRef.current) {
                // 合成收束（提交或取消）后落暂存的提交意图；候选窗里按 Esc 只取消
                // 候选——没有暂存意图的 compositionend 不提交，编辑继续
                pendingCommitRef.current = false
                if (editor.store.ui.editing !== null) doCommit()
            }
        },
        [doCommit, editor],
    )

    const ownsEventTarget = useCallback((target: EventTarget | null): boolean => {
        if (!(target instanceof Node)) return false
        // 工具条与 textarea 同豁免：工具条任意处点击不得触发表面组件的
        // commitNow/点选/拖动路径
        const toolbar = hostsRef.current.getToolbar?.() ?? null
        if (toolbar !== null && toolbar.contains(target)) return true
        const el = hostsRef.current.getTextarea()
        return el !== null && el.contains(target)
    }, [])

    const armBlurCommit = useCallback((): void => {
        // 会话已清（如画布点按已抢先提交）：blur 无事可做
        if (editor.store.ui.editing === null) return
        cancelBlurCommit()
        // 外部指针交互引发的 blur：豁免本次提交，编辑会话保持（点属性面板改样式）
        if (suppressNextBlurRef.current) {
            suppressNextBlurRef.current = false
            return
        }
        blurTimerRef.current = setTimeout(() => {
            blurTimerRef.current = null
            // 焦点已落回 textarea（同一宏任务内的重新聚焦）：取消提交
            const el = hostsRef.current.getTextarea()
            if (el !== null && document.activeElement === el) return
            // 合成中：意图暂存，compositionend 再落（键盘分支守卫的等价覆盖）
            if (composingRef.current) {
                pendingCommitRef.current = true
                return
            }
            doCommit()
        }, 0)
    }, [cancelBlurCommit, doCommit, editor])

    // 窗口捕获阶段的指针桥：编辑中在画布外按下（属性面板/工具栏/页面其他处）
    // → 豁免紧随的 blur 提交，pointerup 恢复（按下未成焦点的场景也复位）。
    // 工具条目标：字体下拉/字号输入/拾色器等输入件真实夺焦引发的 textarea blur
    // 与「点面板」同门豁免——否则点开下拉/聚焦输入框即触发延迟提交、会话当场
    // 退出。画布内点按不在此处理——表面组件的 pointerdown 显式走 commitNow。
    useEffect(() => {
        const onWindowPointerDown = (e: PointerEvent): void => {
            if (editor.store.ui.editing === null) return
            const toolbar = hostsRef.current.getToolbar?.() ?? null
            if (toolbar !== null && e.target instanceof Node && toolbar.contains(e.target)) {
                suppressNextBlurRef.current = true
                return
            }
            if (ownsEventTarget(e.target)) return
            const host = hostsRef.current.getHost()
            if (host !== null && host.contains(e.target as Node)) return
            suppressNextBlurRef.current = true
        }
        const onWindowPointerUp = (): void => {
            suppressNextBlurRef.current = false
        }
        window.addEventListener('pointerdown', onWindowPointerDown, true)
        window.addEventListener('pointerup', onWindowPointerUp, true)
        return () => {
            window.removeEventListener('pointerdown', onWindowPointerDown, true)
            window.removeEventListener('pointerup', onWindowPointerUp, true)
            cancelBlurCommit()
        }
    }, [editor, ownsEventTarget, cancelBlurCommit])

    // ---- 入口与权威写（内核意图级 API 的转发） ----

    const beginAt = useCallback(
        (sceneX: number, sceneY: number): boolean => {
            const path = editor.hitTest(sceneX, sceneY)
            return path !== null && editor.beginTextEdit(path)
        },
        [editor],
    )

    const beginTextEdit = useCallback((path: LayerPath): boolean => editor.beginTextEdit(path), [editor])

    const setExpressionMode = useCallback(
        (expression: boolean): void => {
            const current = editor.store.ui.editing
            if (!current || current.expression === expression) return
            editor.store.setEditing({ ...current, expression })
        },
        [editor],
    )

    const updateStyleField = useCallback(
        (key: readonly string[], value: unknown, final: boolean): void => {
            const path = editor.store.ui.editing?.path
            if (!path) return
            const mergeKey = selectionFieldMergeKey(path, key)
            editor.updateSpec(path, key, value, { mergeKey })
            if (final) editor.store.closeMerge(mergeKey)
        },
        [editor],
    )

    return {
        editing,
        layout,
        draftSeq: session?.draftSeq,
        style: textAreaStyleFor(layout, presented),
        toolbarStyle: toolbarStyleFor(toolbarFrame),
        toolbarTagStyle: toolbarTagStyleFor(toolbarFrame),
        scale: presented.zoom,
        composing: composingRef.current,
        setComposing,
        beginAt,
        beginTextEdit,
        commitNow,
        setExpressionMode,
        updateStyleField,
        armBlurCommit,
        ownsEventTarget,
    }
}
