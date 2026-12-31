/// <reference lib="dom" />

/**
 * 物化状态标识（覆盖层）：pending → 灰叉（对角交叉占位）、failed → 红叉 + 红框
 * （失败态标识）。研究文档 §2.9 的落点是把标识画在覆盖层而非内容层——内容层保持
 * PHP 镜像语义（物化完成前只有背景/边框盒）。工单 05 的 gizmo 覆盖层建立后由
 * 编辑器管线接管调用，本函数只依赖文档与资源状态切片，编辑器/playground 通用。
 */
import { forEachLayerBox } from '@hankchen/canvas'
import type { Canvas as CanvasDoc } from '@hankchen/canvas'

import { resourceRefOf } from './materializer'
import type { ResourceState } from './materializer'

const PENDING_STROKE = 'rgba(100, 116, 139, 0.6)'
const FAILED_STROKE = '#ef4444'
const FAILED_LINE_WIDTH = 2

/**
 * 失败标识最小可辨尺寸（屏幕像素）：盒在屏幕上任一维度低于此值时，红框与叉
 * 按此值折算绘制。叉臂跨越保底盒对角线（≥ 6√2px 屏），两维 ≥ 保底即臂 ≥ 保底。
 */
export const FAILED_MARKER_MIN_SCREEN_PX = 6

/** 标识绘制盒（场景坐标，x/y 为左上角） */
export interface MarkerBox {
    x: number
    y: number
    width: number
    height: number
}

/** 失败标识绘制几何（场景坐标）：box 供叉跨越，frame 供红框描边 */
export interface FailedMarkerGeometry {
    /** 叉跨越的绘制盒：屏幕域任一维度低于保底即以保底值折算（盒中心不动） */
    box: MarkerBox
    /** 红框描边盒：正常盒内缩 1px 避让图层边框；保底盒全尺寸（内缩会缩掉保底） */
    frame: MarkerBox
}

/**
 * 失败标识尺寸决策（纯函数）：屏幕尺寸 = 场景尺寸 × zoom，低于保底的维度以
 * 「保底 / zoom」折算回场景坐标并保持盒中心。zoom 必须为正（内核视口缩放下界
 * 5%，恒正）；正常盒（两维均 ≥ 保底）按既有行为返回原盒与内缩红框。
 */
export function failedMarkerGeometry(box: MarkerBox, zoom = 1): FailedMarkerGeometry {
    if (!(zoom > 0)) throw new RangeError(`failedMarkerGeometry: zoom 必须为正，收到 ${zoom}`)
    const centerX = box.x + box.width / 2
    const centerY = box.y + box.height / 2
    const minWidth = Math.max(box.width, FAILED_MARKER_MIN_SCREEN_PX / zoom)
    const minHeight = Math.max(box.height, FAILED_MARKER_MIN_SCREEN_PX / zoom)
    const floored: MarkerBox = {
        x: centerX - minWidth / 2,
        y: centerY - minHeight / 2,
        width: minWidth,
        height: minHeight,
    }
    const flooredAny = minWidth !== box.width || minHeight !== box.height
    const frame: MarkerBox = flooredAny
        ? floored
        : // 正常盒：内缩 1px，避免与图层自身边框叠线（既有行为）
          { x: box.x + 1, y: box.y + 1, width: box.width - 2, height: box.height - 2 }
    return { box: floored, frame }
}

/** 在覆盖层上按资源状态画标识：failed 红叉+红框、pending 灰叉，done/无状态零笔画 */
export function drawResourceMarkers(
    ctx: CanvasRenderingContext2D,
    doc: CanvasDoc,
    state: ResourceState,
    /** 当前视口缩放（屏幕尺寸折算用；缺省 1 = 场景坐标即屏幕坐标） */
    zoom = 1,
): void {
    forEachLayerBox(doc, (layer, box) => {
        const ref = resourceRefOf(layer)
        if (ref === null) return

        const entry = state[ref.key]
        if (!entry || entry.status === 'done') return

        if (entry.status === 'failed') {
            // 失败标识必须可辨：极小盒按屏幕保底折算（几何决策单点，绘制只照几何落笔）
            const geometry = failedMarkerGeometry(box, zoom)
            ctx.strokeStyle = FAILED_STROKE
            ctx.lineWidth = FAILED_LINE_WIDTH
            crossAt(ctx, geometry.box.x, geometry.box.y, geometry.box.width, geometry.box.height)
            ctx.strokeRect(geometry.frame.x, geometry.frame.y, geometry.frame.width, geometry.frame.height)
        } else {
            ctx.strokeStyle = PENDING_STROKE
            ctx.lineWidth = 1
            crossAt(ctx, box.x, box.y, box.width, box.height)
        }
    })
}

/** 对角交叉：beginPath + 两条对角线 + stroke（笔画按调用序可录断言） */
function crossAt(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
): void {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + width, y + height)
    ctx.moveTo(x + width, y)
    ctx.lineTo(x, y + height)
    ctx.stroke()
}
