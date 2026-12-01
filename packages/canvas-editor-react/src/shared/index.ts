/**
 * 跨域切片桥出口：选择/视口/历史/快捷键切片桥（React hooks，store 订阅切片经
 * React 官方外部 store 同步原语 useSyncExternalStore 接线——一次订阅一快照，
 * 不手工 setState 拼装）、可编辑目标谓词。面板域切片（表达式补全、点选器、
 * 字体清单注入缝、下拉底座等）随工票 20261201-af5f/bbc9 逐档补齐——出口面
 * 对等清单白名单按档摘除（scripts/check-export-parity.mjs）。
 */
export { isEditableEventTarget } from './editableTarget'
