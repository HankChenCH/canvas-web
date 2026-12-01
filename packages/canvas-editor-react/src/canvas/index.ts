/**
 * 画布表面域出口：双层 canvas 表面（CanvasSurface）与覆盖画笔（gizmo/画拉
 * 橡皮筋）、rAF 帧调度、DPR 桥。浮层组（文本编辑 overlay、右键菜单、查找条、
 * 对齐浮条、标尺、参考线层）随工票 20261201-fee5 逐件补齐——出口面对等清单
 * 白名单按档摘除（scripts/check-export-parity.mjs）。
 */
export { CanvasSurface, type CanvasSurfaceProps, type CanvasSurfaceReady } from './CanvasSurface'
export { drawCreateRubberBand } from './createBand'
export { createGizmoOverlayPainter, drawSelectionGizmo, type GizmoOptions } from './gizmo'
export { createRafScheduler } from './scheduler'
export { useDpr, watchDprChanges } from './useDpr'
