/**
 * 画布表面域出口：双层 canvas 表面（CanvasSurface）与其内挂 overlay（文本编辑、
 * 右键菜单、查找条）、浮于画布的呈现件（对齐浮条、标尺、参考线层）、gizmo/查找
 * 命中/画拉橡皮筋覆盖画笔、rAF 帧调度、DPR 桥、文本编辑/查找会话切片桥（工票
 * 20261201-fee5 浮层组齐备，出口面与 vue 包同面）。GuidesOverlayHandle 是 react
 * 形态特有导出（宿主转发 Ruler 手势回调的 handle 契约；vue 侧 defineExpose 无
 * 导出对应物，白名单显式豁免）。内挂 overlay 的 handle（文本编辑/右键菜单/查找条）
 * 是 CanvasSurface 内部接线面，不出域出口。
 */
export { CanvasSurface, type CanvasSurfaceProps, type CanvasSurfaceReady } from './CanvasSurface'
export { AlignFloatBar } from './AlignFloatBar'
export { ContextMenu } from './ContextMenu'
export { EditOverlayToolbar } from './EditOverlayToolbar'
export { FindBar } from './FindBar'
export { GuidesOverlay, type GuidesOverlayHandle } from './GuidesOverlay'
export { Ruler, type RulerGuideGesture } from './Ruler'
export { TextEditingOverlay } from './TextEditingOverlay'
export { drawCreateRubberBand } from './createBand'
export { drawFindMatches, type FindHighlightOptions } from './findHighlight'
export { createGizmoOverlayPainter, drawSelectionGizmo, type GizmoOptions } from './gizmo'
export { createRafScheduler } from './scheduler'
export { useDpr, watchDprChanges } from './useDpr'
export { useFindSession, type FindSessionSlice } from './useFindSession'
export { useTextEditing, type TextEditingBinding, type TextEditingHosts } from './useTextEditing'
