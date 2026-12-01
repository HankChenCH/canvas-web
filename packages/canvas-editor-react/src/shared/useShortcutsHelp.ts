/**
 * useShortcutsHelp：快捷键帮助面板的单例开合态。
 *
 * 模块级外部 store 即单例：⌘/（useShortcuts 桥拦截注册表 helpShortcuts 条目路由
 * 至此）与状态栏「快捷键」段按钮（后续工票）两个入口共享同一 open 态。对话态是
 * UI 关注点——不经内核 dispatcher、不进内核 store（executeShortcut 对该动作恒
 * false）。帮助面板展示件（后续工票镜像）读取此态渲染。
 * 订阅经 useSyncExternalStore 接线，读数随组件卸载注销；set 动作是模块级纯函数。
 */
import { useSyncExternalStore } from 'react'

let open = false
const listeners = new Set<() => void>()

function setOpen(value: boolean): void {
    if (open === value) return
    open = value
    for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

const getSnapshot = (): boolean => open

export interface ShortcutsHelp {
    /** 面板开合态（单例共享，双入口同源） */
    open: boolean
    show(): void
    close(): void
    toggle(): void
}

export function useShortcutsHelp(): ShortcutsHelp {
    const current = useSyncExternalStore(subscribe, getSnapshot)
    return {
        open: current,
        show: () => setOpen(true),
        close: () => setOpen(false),
        toggle: () => setOpen(!open),
    }
}
