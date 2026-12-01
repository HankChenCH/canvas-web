/**
 * GuidesOverlay：画布域参考线层（工票 20261201-fee5，vue 包 canvas/GuidesOverlay.vue
 * 同源镜像；ruler-guides-snap 工单 03，ADR 0012）。
 *
 * 呈现通道：gizmo 同款 OverlayPainter 缝是 canvas 绘制，给不了两样本组件要的东西
 * ——data-guide-* 与 data-snap-* 目验钩子（自动化锚点，需要真实元素）与参考线上
 * 的指针事件（拖回删除手势；overlay canvas 是 pointer-events:none）。故开 DOM
 * 呈现层：根铺满宿主挂载点、pointer-events:none，只有参考线命中条留事件，吸附线
 * 纯回显。
 *
 * 两个概念（视觉必须可区分）：
 * - 参考线（guide）：使用者从标尺拖出的会话级对位轴——读内核 listGuides，横跨
 *   可视窗口实线（自标尺条底下起线），驻留到拖回标尺删除；
 * - 吸附线（snap line）：拖动会话命中吸附轴的瞬时回显——读内核命中轴查询
 *   （store.ui.snapAxes，dragTo 写入 / endDrag 清空），虚线区分，松手即消失。
 *
 * 标尺拖出参考线的落点在宿主接线：Ruler 的 onGuideDrag* 四回调经宿主转发到本组
 * 件 handle 的同名四方法（载荷 RulerGuideGesture，场景坐标）。拖出途中预览线自身
 * 吸附——复用内核同一吸附数学（guideSnap.snapGuideAxis，源 = 可见根层盒缘与中心 +
 * 画布中轴 + 已有参考线）；抬手落线调 addGuide，落点恰在既有同向参考线轴上则跳过
 * （吸附贴合防双线）；cancel（系统接管指针）丢弃中断手势不落线。
 *
 * 拖动再定位：参考线命中条上按下抓取，线随指针吸附跟随（复用拖出落线同一吸附
 * 数学，excludeGuideId 排除自身轴防原位粘滞）；松手三歧——落点在标尺条上
 * （document.elementFromPoint 命中 data-ruler-*，钩子即判定面、不感知宿主挂载
 * 几何）调 removeGuide（拖回删除）；落点恰在既有同向参考线轴上（吸附贴合所致）
 * 合并删除被拖线（防同轴双线，与拖出落线同门）；其余落点 updateGuide 原位改写
 * （吸附后位置，未拖动即内核位——点击不拖零副作用）。
 *
 * 与内容层同一呈现视口（读 ui.viewport 分支）：线上轴向位置 = (场景值 − viewport
 * 原点) × zoom。挂载契约同 Ruler：根铺满宿主给的挂载点（与画布内容区重合），
 * 页面定位归宿主；根 overflow:hidden + 壳层同族圆角把满幅线体裁进可视窗口（挂点
 * 次序保证标尺条盖在参考线之上——线自标尺底下钻出）。
 */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react'

import type { EditorSession, GuideOrientation, SnapAxis } from '@hankchen/canvas-editor'

import { snapGuideAxis } from './guideSnap'
import type { RulerGuideGesture } from './Ruler'
import { useViewport } from '../shared/useViewport'
import './guides.css'

export interface GuidesOverlayHandle {
    /** 标尺起手势：预览线呈吸附后位置 */
    beginGuideDrag(gesture: RulerGuideGesture): void
    /** 手势途中跟随（轴向一致的增量才消费） */
    moveGuideDrag(gesture: RulerGuideGesture): void
    /** 抬手落线：吸附求位后落库，落点在既有同向轴上跳过（防双线） */
    endGuideDrag(gesture: RulerGuideGesture): void
    /** 系统接管指针：丢弃中断手势不落线 */
    cancelGuideDrag(): void
}

export interface GuidesOverlayProps {
    editor: EditorSession
    /** 宿主持有的手势对接 handle（React 19 ref 即 prop） */
    ref?: Ref<GuidesOverlayHandle>
}

/** 手势位置经内核同一吸附数学求位（预览与落线同源同值） */
function snappedGesture(editor: EditorSession, gesture: RulerGuideGesture): RulerGuideGesture {
    return {
        orientation: gesture.orientation,
        position: snapGuideAxis(editor, gesture.orientation, gesture.position),
    }
}

/** 钩子读数保留两位小数（吸附求位的浮点尾差在此收敛，目验断言友好） */
function formatPosition(value: number): string {
    return String(Math.round(value * 100) / 100)
}

/** 列表切片的版本计数缓存桥：listGuides/listSnapAxes 每次调用展开新数组（无稳定
 *  快照），useSyncExternalStore 快照须引用稳定——通知驱动版本号失效、缓存复合快照 */
function useListSlice<T>(editor: EditorSession, branches: ReadonlySet<string>, list: () => readonly T[]): readonly T[] {
    const versionRef = useRef(0)
    const cacheRef = useRef<{ version: number; snapshot: readonly T[] } | null>(null)
    const subscribe = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'doc' || (change.scope === 'ui' && branches.has(change.branch))) {
                    versionRef.current += 1
                    onStoreChange()
                }
            }),
        // 分支集合以调用方字面量常传（模块内三处固定集合），不进依赖
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [editor],
    )
    const getSnapshot = useCallback((): readonly T[] => {
        const cached = cacheRef.current
        if (cached !== null && cached.version === versionRef.current) return cached.snapshot
        const snapshot = list()
        cacheRef.current = { version: versionRef.current, snapshot }
        return snapshot
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor])
    return useSyncExternalStore(subscribe, getSnapshot)
}

const GUIDE_BRANCHES = new Set(['guides'])
const SNAP_BRANCHES = new Set(['snapAxes'])

export function GuidesOverlay({ editor, ref }: GuidesOverlayProps): ReactNode {
    // ---- 内核态桥（ui 分支通知 → 缓存快照；doc 换档全量重读） ----

    const viewport = useViewport(editor)
    const doc = useSyncExternalStore(
        useCallback(
            (onStoreChange: () => void) =>
                editor.subscribe((change) => {
                    if (change.scope === 'doc') onStoreChange()
                }),
            [editor],
        ),
        () => editor.store.doc,
    )
    const guides = useListSlice(editor, GUIDE_BRANCHES, () => editor.listGuides())
    // 吸附线读内核命中轴只读查询（对外查询面 listSnapAxes），订阅走 ui.snapAxes
    // 分支通知
    const snapAxes = useListSlice<SnapAxis>(editor, SNAP_BRANCHES, () => editor.listSnapAxes())

    // ---- 几何：场景 → 挂载点屏幕坐标（与 Ruler 条内偏移同一换算式） ----

    const viewportRef = useRef(viewport)
    viewportRef.current = viewport
    const docRef = useRef(doc)
    docRef.current = doc

    /**
     * 线体沿轴向满幅（自标尺条底下起线、横跨整个可视窗口）——轴向定位随场景值
     * 换算，轴向尺寸恒 top/left 0 + 100%，不随视口平移伸缩；可视窗口边缘的收边
     * 归根节点 overflow:hidden + 壳层同族圆角（见样式）。渲染期直读（hook 桥的
     * 快照即现值），事件回调路径走 ref。
     */
    function lineStyle(orientation: GuideOrientation, position: number): Record<string, string> {
        const d = docRef.current
        const v = viewportRef.current
        if (!d) return { display: 'none' }
        if (orientation === 'vertical') {
            return {
                left: `${(position - v.x) * v.zoom}px`,
                top: '0px',
                height: '100%',
            }
        }
        return {
            top: `${(position - v.y) * v.zoom}px`,
            left: '0px',
            width: '100%',
        }
    }

    // ---- 标尺拖出参考线：预览 + 落线（宿主转发 Ruler 四回调的对接面） ----

    // 预览线双轨：ref 是手势回调的同步判定面（end 的防双线判定读它，不经渲染），
    // state 是渲染镜像
    const previewRef = useRef<RulerGuideGesture | null>(null)
    const [preview, setPreviewState] = useState<RulerGuideGesture | null>(null)
    const setPreview = useCallback((gesture: RulerGuideGesture | null): void => {
        previewRef.current = gesture
        setPreviewState(gesture)
    }, [])

    const beginGuideDrag = useCallback(
        (gesture: RulerGuideGesture): void => {
            setPreview(snappedGesture(editor, gesture))
        },
        [editor, setPreview],
    )

    const moveGuideDrag = useCallback(
        (gesture: RulerGuideGesture): void => {
            const current = previewRef.current
            if (current === null || current.orientation !== gesture.orientation) return
            setPreview(snappedGesture(editor, gesture))
        },
        [editor, setPreview],
    )

    const endGuideDrag = useCallback(
        (gesture: RulerGuideGesture): void => {
            const current = previewRef.current
            setPreview(null)
            if (current === null) return
            const { orientation, position } = snappedGesture(editor, gesture)
            // 落点恰在既有同向参考线轴上（吸附贴合所致）跳过落线，防同轴双线
            const exists = editor
                .listGuides()
                .some(
                    (guide) =>
                        guide.orientation === orientation &&
                        Math.abs(guide.position - position) < 1e-6,
                )
            if (!exists) editor.addGuide({ orientation, position })
        },
        [editor, setPreview],
    )

    const cancelGuideDrag = useCallback((): void => {
        setPreview(null)
    }, [setPreview])

    useImperativeHandle(ref, () => ({ beginGuideDrag, moveGuideDrag, endGuideDrag, cancelGuideDrag }))

    // ---- 抓取手势：拖动再定位 + 拖回标尺删除 ----

    interface DragBackState {
        readonly id: number
        readonly orientation: GuideOrientation
        readonly pointerId: number
        /** 抓取途中最后吸附位（松手落定值）；未拖动即内核位——点击不拖零副作用 */
        readonly current: number
        readonly overRuler: boolean
    }

    const [dragBack, setDragBack] = useState<DragBackState | null>(null)
    const rootRef = useRef<HTMLDivElement | null>(null)

    /** 指针沿轴向的场景坐标：挂载点与画布内容区重合（挂载契约），根内偏移即内容区偏移 */
    function pointerScene(e: PointerEvent, orientation: GuideOrientation): number {
        const rect = rootRef.current?.getBoundingClientRect()
        const v = viewportRef.current
        const left = rect?.left ?? 0
        const top = rect?.top ?? 0
        return orientation === 'vertical'
            ? v.x + (e.clientX - left) / v.zoom
            : v.y + (e.clientY - top) / v.zoom
    }

    /** 落点是否在标尺条上（拖回删除判定面）：data-ruler-* 钩子即判定面 */
    function isOverRuler(clientX: number, clientY: number): boolean {
        const el = document.elementFromPoint(clientX, clientY)
        return el !== null && el.closest('[data-ruler-top], [data-ruler-left]') !== null
    }

    function grabCapture(e: React.PointerEvent): void {
        // 抓取失败不拦手势：真实指针 pointerdown 恒成功；jsdom 无活跃指针表会抛错
        try {
            ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        } catch {
            // jsdom：无活跃指针表，抓取不可用
        }
    }

    function releaseCapture(e: React.PointerEvent): void {
        try {
            ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
        } catch {
            // jsdom：同抓取
        }
    }

    function onGuidePointerDown(e: React.PointerEvent, guide: { id: number; orientation: GuideOrientation; position: number }): void {
        if (e.button !== 0 || dragBack !== null) return
        e.preventDefault()
        // 命中条一次只抓一条（guard 已挡住抓取中的二次按下）；内核写入只发生在
        // 抬手（标尺 → removeGuide / 同轴贴合 → 合并删除 / 其余 → updateGuide），
        // 抓取途中零内核写入
        setDragBack({
            id: guide.id,
            orientation: guide.orientation,
            pointerId: e.pointerId,
            current: guide.position,
            overRuler: false,
        })
        grabCapture(e)
    }

    function onGuidePointerMove(e: React.PointerEvent): void {
        const active = dragBack
        if (active === null || e.pointerId !== active.pointerId) return
        setDragBack({
            ...active,
            // 吸附跟随（与拖出落线同一求位缝）；排除自身轴防原位粘滞
            current: snapGuideAxis(editor, active.orientation, pointerScene(e.nativeEvent, active.orientation), active.id),
            overRuler: isOverRuler(e.clientX, e.clientY),
        })
    }

    function onGuidePointerUp(e: React.PointerEvent): void {
        const active = dragBack
        if (active === null || e.pointerId !== active.pointerId) return
        setDragBack(null)
        releaseCapture(e)
        // 松手三歧（呈现注释）：落点在标尺条上（与最后一步 move 同点即同值）拖回
        // 删除；落点恰在既有同向参考线轴上（吸附贴合）合并删除防同轴双线；其余
        // 再定位
        if (isOverRuler(e.clientX, e.clientY)) {
            editor.removeGuide(active.id)
            return
        }
        const coincides = editor
            .listGuides()
            .some(
                (guide) =>
                    guide.id !== active.id &&
                    guide.orientation === active.orientation &&
                    Math.abs(guide.position - active.current) < 1e-6,
            )
        if (coincides) editor.removeGuide(active.id)
        else editor.updateGuide(active.id, active.current)
    }

    function onGuidePointerCancel(e: React.PointerEvent): void {
        const active = dragBack
        if (active === null || e.pointerId !== active.pointerId) return
        setDragBack(null)
        releaseCapture(e)
    }

    /** 呈现位置：抓取中随指针（吸附后），其余为内核位 */
    const guideVms = guides.map((guide) => {
        const active = dragBack
        if (active !== null && active.id === guide.id) {
            return { id: guide.id, orientation: guide.orientation, position: active.current, dragging: true, overRuler: active.overRuler }
        }
        return { id: guide.id, orientation: guide.orientation, position: guide.position, dragging: false, overRuler: false }
    })

    return (
        <div ref={rootRef} className="cn-guides" data-guide-overlay>
            {/* 吸附线：瞬时回显垫底（拖动会话命中轴，endDrag 清空即消失） */}
            {snapAxes.map((axis, index) => (
                <div
                    key={`${axis.orientation}-${axis.position}-${index}`}
                    className={`cn-guides__snap cn-guides__snap--${axis.orientation}`}
                    data-snap-line
                    data-snap-orientation={axis.orientation}
                    data-snap-position={formatPosition(axis.position)}
                    data-snap-source={axis.source}
                    style={lineStyle(axis.orientation, axis.position)}
                ></div>
            ))}
            {/* 会话参考线：驻留实线 + 命中条（拖回标尺删除手势在此） */}
            {guideVms.map((guide) => (
                <div
                    key={guide.id}
                    className={[
                        'cn-guides__guide',
                        `cn-guides__guide--${guide.orientation}`,
                        guide.dragging ? 'cn-guides__guide--grabbed' : '',
                        guide.overRuler ? 'cn-guides__guide--will-delete' : '',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    data-guide-line={guide.id}
                    data-guide-orientation={guide.orientation}
                    data-guide-position={formatPosition(guide.position)}
                    data-guide-dragging={guide.dragging ? '' : undefined}
                    style={lineStyle(guide.orientation, guide.position)}
                    onPointerDown={(e) => onGuidePointerDown(e, guide)}
                    onPointerMove={onGuidePointerMove}
                    onPointerUp={onGuidePointerUp}
                    onPointerCancel={onGuidePointerCancel}
                ></div>
            ))}
            {/* 拖出预览线：手势途中呈吸附后位置，落线转正、取消丢弃 */}
            {preview !== null && (
                <div
                    className={`cn-guides__guide cn-guides__guide--preview cn-guides__guide--${preview.orientation}`}
                    data-guide-preview
                    data-guide-orientation={preview.orientation}
                    data-guide-position={formatPosition(preview.position)}
                    style={lineStyle(preview.orientation, preview.position)}
                ></div>
            )}
        </div>
    )
}
