/**
 * Ruler：画布域标尺组件（工票 20261201-fee5，vue 包 canvas/Ruler.vue 同源镜像；
 * ruler-guides-snap 工单 02，ADR 0012）。
 *
 * 顶+左双条 px 刻度 + 角块：0 点=画布左上（视口原点即场景 0，条上位置 =
 * (场景值 − viewport.x/y) × zoom，与内容层同一呈现视口联动——读 ui.viewport
 * 分支，平移/缩放实时联动）。刻度密度按缩放自适应：副刻度走 1-2-5 阶梯取
 * 「屏幕间距不低于 TICK_MIN_SPACING_PX」的最小档，主刻度 = 5×副刻度、带读数。
 * 刻度几何为模块级纯函数 buildTicks（不进 barrel，单测直打）。
 *
 * 常显、开关态只读内核：⇧R → shortcuts 注册表 → toggleRulers → ui.rulersVisible
 * 分支通知，组件随显随隐（键位随内核注册表自带，组件零键位代码）。
 *
 * 标尺条承载「拖出参考线」手势起点：顶条按下 → 垂直参考线、左条 → 水平参考线
 * （方向判定），按下/移动/抬起发 onGuideDragStart/Move/End，载荷为轴向 + 场景
 * 坐标（RulerGuideGesture）；pointercancel（系统接管指针，如触屏边缘滑出）单发
 * onGuideDragCancel——与抬手落线区分，参考线层据此丢弃被中断的手势。参考线的
 * 落线、预览与拖回删除归宿主接线的参考线层（GuidesOverlay），本组件不调
 * addGuide/removeGuide。指针抓取（setPointerCapture）保证拖出途中指针滑入画布
 * 仍持续送达标尺条。
 *
 * 挂载契约（归宿主）：组件自身不含页面定位——根铺满宿主给的挂载点（如画布容器
 * 上的 absolute inset:0 壳），两条只锚定根内上缘/左缘；条的外缘与画布内容区对应
 * 边贴边对齐，条内偏移才等于内容区偏移（手势坐标换算前提）。逐件 data-ruler-*
 * 目验钩子；两条 role="img" + aria-label + title（刻度读数是装饰性数字，随 role
 * 语义对读屏隐去）。
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

import type { EditorSession, GuideOrientation } from '@hankchen/canvas-editor'

import { useViewport } from '../shared/useViewport'
import './ruler.css'

/** 标尺拖出参考线的手势载荷（参考线层消费）：轴向 + 场景坐标 */
export interface RulerGuideGesture {
    readonly orientation: GuideOrientation
    readonly position: number
}

export interface RulerProps {
    editor: EditorSession
    /** 顶/左条按下起手势（落点预览归宿主接线的参考线层） */
    onGuideDragStart?: (gesture: RulerGuideGesture) => void
    onGuideDragMove?: (gesture: RulerGuideGesture) => void
    /** 抬手 = 落线候选（落点恰在既有同向参考线轴上的防双线判定在参考线层） */
    onGuideDragEnd?: (gesture: RulerGuideGesture) => void
    /** 系统接管指针（触屏边缘滑出等）：丢弃中断手势不落线 */
    onGuideDragCancel?: (gesture: RulerGuideGesture) => void
}

// ---- 刻度几何（纯函数）：1-2-5 阶梯按缩放换档 ----

/** 副刻度最小屏幕间距（css px）：低于此间距的档位不放，缩放联动靠换档实现 */
const TICK_MIN_SPACING_PX = 10

/** 副刻度阶梯（场景 px，1-2-5 十进阶）；zoom 边界 5%–800% 内末档必够用 */
const MINOR_STEP_LADDER = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]

/** 主刻度 = 5×副刻度（读数档） */
const MAJOR_PER_MINOR = 5

export interface RulerTick {
    /** 场景坐标（key：平移时逐帧稳定，复用 DOM） */
    readonly scene: number
    /** 条内屏幕位置（css px） */
    readonly position: number
    /** 主刻度读数；副刻度为 null */
    readonly label: string | null
}

/**
 * 一条标尺的刻度序列：origin = 视口原点沿轴的场景坐标（x 或 y），length = 条的
 * 可见长度（屏幕 px）。首刻度向前取整覆盖条缘（负位刻度跳过，不画半截），末刻度
 * 不越过条长；读数只在主刻度上。
 */
export function buildTicks(origin: number, length: number, zoom: number): RulerTick[] {
    if (!(length > 0) || !(zoom > 0) || !Number.isFinite(origin)) return []
    let minor = MINOR_STEP_LADDER[MINOR_STEP_LADDER.length - 1]!
    for (const step of MINOR_STEP_LADDER) {
        if (step * zoom >= TICK_MIN_SPACING_PX) {
            minor = step
            break
        }
    }
    const major = minor * MAJOR_PER_MINOR
    const first = Math.floor(origin / minor) * minor
    const ticks: RulerTick[] = []
    // 逐档累进（i 索引避免浮点累加漂移）；minor×zoom ≥ 间距下限保证步进有界
    for (let i = 0; ; i += 1) {
        const scene = first + i * minor
        const position = (scene - origin) * zoom
        if (position > length) break
        if (position >= 0) {
            const k = scene / major
            const isMajor = Math.abs(k - Math.round(k)) < 1e-6
            ticks.push({ scene, position, label: isMajor ? String(Math.round(scene)) : null })
        }
    }
    return ticks
}

export function Ruler({ editor, onGuideDragStart, onGuideDragMove, onGuideDragEnd, onGuideDragCancel }: RulerProps): ReactNode {
    // ---- 视口与开关态（ui 分支桥，useViewport 同款模式） ----

    const viewport = useViewport(editor)

    const subscribeRulers = useCallback(
        (onStoreChange: () => void) =>
            editor.subscribe((change) => {
                if (change.scope === 'ui' && change.branch === 'rulersVisible') onStoreChange()
            }),
        [editor],
    )
    const rulersVisible = useSyncExternalStore(subscribeRulers, () => editor.store.ui.rulersVisible)

    // ---- 两条的可见长度（jsdom 无布局置 0 → 空刻度；ResizeObserver 补测） ----

    const topRef = useRef<HTMLDivElement | null>(null)
    const leftRef = useRef<HTMLDivElement | null>(null)
    const [topWidth, setTopWidth] = useState(0)
    const [leftHeight, setLeftHeight] = useState(0)

    useEffect(() => {
        const measure = (): void => {
            setTopWidth(topRef.current?.clientWidth ?? 0)
            setLeftHeight(leftRef.current?.clientHeight ?? 0)
        }
        measure()
        // v-show 保挂：开关只切根显隐，两条不被摘除，观察句柄全程有效
        if (typeof ResizeObserver !== 'function') return
        const observer = new ResizeObserver(measure)
        if (topRef.current) observer.observe(topRef.current)
        if (leftRef.current) observer.observe(leftRef.current)
        return () => observer.disconnect()
    }, [])

    const topTicks = buildTicks(viewport.x, topWidth, viewport.zoom)
    const leftTicks = buildTicks(viewport.y, leftHeight, viewport.zoom)

    // ---- 拖出参考线手势（起点在此，落线归参考线层） ----

    const dragRef = useRef<{ pointerId: number; orientation: GuideOrientation } | null>(null)
    const viewportRef = useRef(viewport)
    viewportRef.current = viewport

    /** 指针沿条轴的场景坐标：条外缘与内容区贴边对齐（挂载契约），条内偏移即内容区偏移 */
    function gestureAt(bar: HTMLElement, orientation: GuideOrientation, e: PointerEvent): RulerGuideGesture {
        const rect = bar.getBoundingClientRect()
        const v = viewportRef.current
        const position =
            orientation === 'vertical'
                ? v.x + (e.clientX - rect.left) / v.zoom
                : v.y + (e.clientY - rect.top) / v.zoom
        return { orientation, position }
    }

    function startDrag(e: React.PointerEvent<HTMLDivElement>, orientation: GuideOrientation): void {
        const bar = e.currentTarget
        if (e.button !== 0 || dragRef.current !== null) return
        e.preventDefault()
        dragRef.current = { pointerId: e.pointerId, orientation }
        // 抓取失败不拦手势：真实指针在 pointerdown 时调用恒成功；jsdom 无活跃指针表
        // 会抛错（测试事件直发条上，无需抓取）
        try {
            bar.setPointerCapture(e.pointerId)
        } catch {
            // jsdom：无活跃指针表，抓取不可用
        }
        onGuideDragStart?.(gestureAt(bar, orientation, e.nativeEvent))
    }

    function moveDrag(e: React.PointerEvent<HTMLDivElement>): void {
        const active = dragRef.current
        if (active === null || e.pointerId !== active.pointerId) return
        onGuideDragMove?.(gestureAt(e.currentTarget, active.orientation, e.nativeEvent))
    }

    /** 手势收束（抬手=落线候选，取消=系统接管指针）；回调名区分语义，载荷同形 */
    function finishDrag(e: React.PointerEvent<HTMLDivElement>, fire: 'end' | 'cancel'): void {
        const active = dragRef.current
        if (active === null || e.pointerId !== active.pointerId) return
        dragRef.current = null
        try {
            e.currentTarget.releasePointerCapture(e.pointerId)
        } catch {
            // jsdom：无活跃指针表，同 pointerdown
        }
        const gesture = gestureAt(e.currentTarget, active.orientation, e.nativeEvent)
        if (fire === 'end') onGuideDragEnd?.(gesture)
        else onGuideDragCancel?.(gesture)
    }

    return (
        <div className="cn-ruler" data-ruler style={rulersVisible ? undefined : { display: 'none' }}>
            <div
                ref={topRef}
                className="cn-ruler__bar cn-ruler__bar--top"
                data-ruler-top
                role="img"
                aria-label="水平标尺"
                title="水平标尺（拖出垂直参考线）"
                onPointerDown={(e) => startDrag(e, 'vertical')}
                onPointerMove={moveDrag}
                onPointerUp={(e) => finishDrag(e, 'end')}
                onPointerCancel={(e) => finishDrag(e, 'cancel')}
            >
                {topTicks.map((tick) => (
                    <span
                        key={tick.scene}
                        className={`cn-ruler__tick${tick.label !== null ? ' cn-ruler__tick--major' : ''}`}
                        style={{ left: `${tick.position}px` }}
                    >
                        {tick.label !== null && <span className="cn-ruler__label">{tick.label}</span>}
                    </span>
                ))}
            </div>
            <div
                ref={leftRef}
                className="cn-ruler__bar cn-ruler__bar--left"
                data-ruler-left
                role="img"
                aria-label="垂直标尺"
                title="垂直标尺（拖出水平参考线）"
                onPointerDown={(e) => startDrag(e, 'horizontal')}
                onPointerMove={moveDrag}
                onPointerUp={(e) => finishDrag(e, 'end')}
                onPointerCancel={(e) => finishDrag(e, 'cancel')}
            >
                {leftTicks.map((tick) => (
                    <span
                        key={tick.scene}
                        className={`cn-ruler__tick${tick.label !== null ? ' cn-ruler__tick--major' : ''}`}
                        style={{ top: `${tick.position}px` }}
                    >
                        {tick.label !== null && <span className="cn-ruler__label">{tick.label}</span>}
                    </span>
                ))}
            </div>
            <div className="cn-ruler__corner" data-ruler-corner aria-hidden="true"></div>
        </div>
    )
}
