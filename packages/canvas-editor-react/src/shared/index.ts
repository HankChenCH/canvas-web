/**
 * 跨域切片桥出口：选择/视口/历史/快捷键切片桥（React hooks，store 订阅切片经
 * React 官方外部 store 同步原语 useSyncExternalStore 接线——一次订阅一快照，
 * 不手工 setState 拼装）、快捷键帮助面板开合单例、状态栏瞬时反馈单例、编辑器
 * 主题状态（日间/夜间单例 + set/toggle，写出即同步 data-cn-theme 信号）、
 * 快捷键展示侧纯函数与常量（键位符号/平台侦测/武装提示句）、可编辑目标谓词、
 * DOM File 上传组装。这是唯一允许被各域引用的层——域间横向 import 被依赖红线
 * （editor-react-*-isolation）禁止，跨域消费一律收口到这里。
 * 面板域切片（表达式补全、点选器、字体清单注入缝、下拉底座、帮助面板展示件等）
 * 随工票 20261201-af5f/bbc9 逐档补齐——出口面对等清单白名单按档摘除
 * （scripts/check-export-parity.mjs）。
 */
export { isEditableEventTarget } from './editableTarget'
export { FONT_PICKER_KEY, injectFontPicker, type FontPickerContext } from './fontPicker'
export { ARM_LAYER_CREATE_HINT, detectShortcutPlatform, shortcutActionLabel } from './shortcutsHelp'
// 下拉底座 + 帮助面板展示件 + schema 声明切片（工票 20261201-bbc9 档：面板呈现件
// 与开合底座随消费域面板工票镜像，白名单按档摘除 scripts/export-parity.whitelist.json）
export { HelpDialog } from './HelpDialog'
export { DropdownMenu } from './DropdownMenu'
export {
    useDropdownMenu,
    type DropdownMenuController,
    type DropdownMenuEntry,
    type DropdownMenuItem,
    type DropdownMenuSlotProps,
} from './useDropdownMenu'
export { DATA_SOURCE_GATE_HINT, useDataSourceSchema, useDataSourceSchemaRejection } from './useDataSourceSchema'
// 文档交换 hook（工票 20261201-0433，spec FR-9）：载入/取出走内核 EditorSession
// 既有公共面，wire 编解码器宿主注入（@hankchen/canvas decodeGraph/encodeGraph）；
// 本 hook 为 spec 单侧指派的 react 形态（vue 宿主直接调内核门面，vue 包无对应
// composable），出口对等清单按等价类登记（scripts/check-export-parity.mjs）
export {
    useDocumentExchange,
    type DocumentCodec,
    type DocumentExchange,
} from './useDocumentExchange'
export { useHistory, type HistoryAvailability } from './useHistory'
export { useCnTheme, type CnTheme } from './useCnTheme'
export { useSelection } from './useSelection'
export { useShortcuts } from './useShortcuts'
export { useShortcutsHelp, type ShortcutsHelp } from './useShortcutsHelp'
export { useTransientFeedback, type TransientFeedback } from './useTransientFeedback'
export { uploadFileFromDom } from './uploadFile'
export { useViewport } from './useViewport'
export { PanelIcon } from './PanelIcon'
export { Tooltip } from './Tooltip'
// 属性面板域消费面（工票 20261201-af5f 档）：表达式补全五件、路径选择器与
// 纯函数族（白名单按档摘除 scripts/export-parity.whitelist.json）
export { ExpressionCompletionPopup } from './ExpressionCompletionPopup'
export { ExpressionPathPicker } from './ExpressionPathPicker'
export { applyCompletion, type CompletionItem, type CompletionResult, type CompletionSource } from './completion'
export { measureCursorAnchor, type CompletionAnchor } from './completionAnchor'
export {
    expressionCompletionSource,
    expressionFieldContext,
    type ExpressionFieldContext,
} from './expressionContext'
export { useExpressionCompletion, type ExpressionCompletionState } from './useExpressionCompletion'
export { expressionDiagnosticHint, useExpressionDiagnostics } from './useExpressionDiagnostics'
export { rowsPathPickerSource, rowsPathValueDrifts } from './rowsPathPickerSource'
export { attachResourceTemplate, stripResourceTemplate } from './resourceTemplate'
export { pathPickerEntries, type PathPickerEntry, type PathPickerMode } from './pathPickerModel'
export {
    placePopupInViewport,
    POPUP_GAP,
    POPUP_MARGIN,
    type PopupAnchorBox,
    type PopupViewportPosition,
} from './popupPosition'
export { selectionFieldMergeKey } from './mergeKey'
