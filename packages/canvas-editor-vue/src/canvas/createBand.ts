/// <reference lib="dom" />

/**
 * 画拉建层橡皮筋覆盖层画笔（drag-create 工单 02）：半透明底 + 虚线矩形 +
 * W×H 尺寸气泡。gizmo 同缝——场景空间绘制，宿主组合进 overlayPainter 时施加
 * 与内容层同一呈现变换（视口变换同公式，见 gizmo.ts 模块头），会话态直读内核
 * ui.create（drag-create 工单 01：rect 是 createTo 求位产物——两点正规化 +
 * QR 钳方 + 吸附修正已并入，此处零求位零命中查询）。吸附线回显不走这里：
 * 命中轴在 ui.snapAxes，GuidesOverlay 既有通道回显（零新呈现代码）。
 *
 * 屏幕观感恒定口径同 gizmo 柄：线宽/虚线段/间隙/圆角/字号皆 css px / zoom
 * 折算场景单位，任意缩放下屏幕读数不变。零尺寸矩形（按下未动）不画——不出现
 * 「0 × 0」气泡噪声；死区内微位移照画（瞬时态，endCreate 落库分流在内核）。
 */
import type { EditorSession, OverlayPaintArgs } from '@hankchen/canvas-editor'

/** 橡皮筋描边色（gizmo 选中框同族蓝）与半透明底 */
const BAND_COLOR = '#2563eb'
const BAND_FILL = 'rgba(37, 99, 235, 0.08)'
/** 虚线段/间隔与线宽（css px，屏幕恒定；场景值 = 值 / zoom） */
const BAND_DASH_PX = [4, 3]
const BAND_WIDTH_PX = 1
/** 气泡：暗底白字胶囊（drop-hint/ContextMenu 同族 #0b1220 底），挂矩形右下角 */
const BUBBLE_BG = 'rgba(11, 18, 32, 0.9)'
const BUBBLE_TEXT = '#ffffff'
const BUBBLE_FONT_PX = 11
const BUBBLE_PAD_X_PX = 6
const BUBBLE_PAD_Y_PX = 3
const BUBBLE_RADIUS_PX = 3
const BUBBLE_GAP_PX = 6
// 气泡贴缘翻转与钳制见 placeBubbleAxis（矩形右/下缘越出画布视口翻矩形内侧，
// 翻转仍放不下钳入视口；视口未量到不误翻）

/** 已发过 roundRect 降级留痕的 ctx 实例（WeakSet 按实例记，非模块级布尔） */
const roundRectWarnedCtxs = new WeakSet<object>()

/**
 * 往 ctx 追加圆角矩形闭合路径（气泡胶囊底）。roundRect 特性检测（spec
 * 20261130-42ff 实现决策 6，CODING_STANDARDS 特性检测模式、ADR 0002 同精神）：
 * 「为函数」必要条件单边判定——支持时走原生路径且零留痕；缺失时降级 arc 四弧
 * 拼合（Canvas2D 极老基线原语）绘制等效闭合形状，并按 ctx 实例一次性
 * console.warn 留痕缺失能力名，不无声吞掉。半径按原生 roundRect 语义钳到
 * min(w, h)/2，降级与原生两径在边界输入下也等效。
 */
function traceRoundedRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
): void {
    if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, width, height, radius)
        return
    }
    if (!roundRectWarnedCtxs.has(ctx)) {
        roundRectWarnedCtxs.add(ctx)
        console.warn(
            '[canvas-editor-vue] ctx.roundRect 缺失：气泡圆角降级为 arc 四弧拼合（等效闭合形状）',
        )
    }
    const r = Math.min(radius, width / 2, height / 2)
    ctx.moveTo(x + r, y)
    ctx.arc(x + width - r, y + r, r, -Math.PI / 2, 0) // 右上角，弧间由 arc 隐式直线连边
    ctx.arc(x + width - r, y + height - r, r, 0, Math.PI / 2) // 右下角
    ctx.arc(x + r, y + height - r, r, Math.PI / 2, Math.PI) // 左下角
    ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5) // 左上角
    ctx.closePath()
}

/**
 * 气泡单轴落点（钳位先例 placePopupInViewport 同款三段决策）：外侧优先 → 气泡盒
 * 越出画布视口翻矩形内侧 → 翻转仍放不下钳入视口（盒缘贴视口界）。翻转触发以
 * 气泡盒整体越出为准（矩形贴缘但外侧仍放得下不扰动）；视口界未量到（surface 边
 * ≤ 0，如呈现环境未同步）按「放得下」处理不误翻转不误钳。
 */
function placeBubbleAxis(
    anchorOutside: number,
    flipInside: number,
    boxSize: number,
    viewportStart: number,
    viewportSpan: number,
): number {
    if (!(viewportSpan > 0)) return anchorOutside
    const viewportEnd = viewportStart + viewportSpan
    if (anchorOutside + boxSize <= viewportEnd) return anchorOutside
    if (flipInside >= viewportStart && flipInside + boxSize <= viewportEnd) return flipInside
    return Math.max(viewportStart, Math.min(anchorOutside, viewportEnd - boxSize))
}

/**
 * 绘制画拉橡皮筋（供组合画笔复用：调用的前提是 ctx 已施加呈现变换）。
 * 无会话或零尺寸矩形（按下未动）零笔画。
 */
export function drawCreateRubberBand(
    ctx: CanvasRenderingContext2D,
    editor: EditorSession,
    args: OverlayPaintArgs,
): void {
    const gesture = editor.store.ui.create
    if (!gesture) return
    const { x, y, width, height } = gesture.rect
    if (width === 0 && height === 0) return
    const zoom = args.viewport.zoom

    // 橡皮筋：半透明底 + 虚线矩形（线宽/虚线屏幕恒定同 gizmo 线宽口径）
    ctx.fillStyle = BAND_FILL
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = BAND_COLOR
    ctx.lineWidth = BAND_WIDTH_PX / zoom
    ctx.setLineDash(BAND_DASH_PX.map((segment) => segment / zoom))
    ctx.strokeRect(x, y, width, height)
    ctx.setLineDash([])

    // W×H 尺寸气泡：暗底胶囊挂矩形右下角外侧，屏幕观感恒定（字号/留白 / zoom）；
    // 矩形右/下缘越出画布视口时翻到矩形内侧显示（画拉到画布角落读数可见）
    const fontPx = BUBBLE_FONT_PX / zoom
    const padX = BUBBLE_PAD_X_PX / zoom
    const padY = BUBBLE_PAD_Y_PX / zoom
    ctx.font = `${fontPx}px system-ui, sans-serif`
    const label = `${Math.round(width)} × ${Math.round(height)}`
    const boxWidth = ctx.measureText(label).width + padX * 2
    const boxHeight = fontPx + padY * 2
    const gap = BUBBLE_GAP_PX / zoom
    // 画布视口的场景界（surface 权威值 / zoom 折算跨度，cam 平移定起点）
    const surface = editor.getSurfaceSize()
    const boxX = placeBubbleAxis(x + width + gap, x + width - gap - boxWidth, boxWidth, args.viewport.x, surface.width / zoom)
    const boxY = placeBubbleAxis(y + height + gap, y + height - gap - boxHeight, boxHeight, args.viewport.y, surface.height / zoom)
    ctx.fillStyle = BUBBLE_BG
    ctx.beginPath()
    traceRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, BUBBLE_RADIUS_PX / zoom)
    ctx.fill()
    ctx.fillStyle = BUBBLE_TEXT
    ctx.textBaseline = 'middle'
    ctx.fillText(label, boxX + padX, boxY + boxHeight / 2)
}
