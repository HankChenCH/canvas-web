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
export { ARM_LAYER_CREATE_HINT, detectShortcutPlatform, shortcutActionLabel, shortcutKeyLabel, type ShortcutPlatform } from './shortcutsHelp'
export { useHistory, type HistoryAvailability } from './useHistory'
export { useCnTheme, type CnTheme } from './useCnTheme'
export { useSelection } from './useSelection'
export { useShortcuts } from './useShortcuts'
export { useShortcutsHelp, type ShortcutsHelp } from './useShortcutsHelp'
export { useTransientFeedback, type TransientFeedback } from './useTransientFeedback'
export { uploadFileFromDom } from './uploadFile'
export { useViewport } from './useViewport'
