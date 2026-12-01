/**
 * 设备像素比（dpr）跟随：matchMedia 自再注册（MDN 标准手法，覆盖跨屏拖动/
 * 页面缩放）。CanvasSurface 与文本编辑 overlay 共用同一 dpr 口径——两侧消费
 * 同一呈现视口，物理像素对齐不漂移。（vue 包 useDpr.ts 同源镜像。）
 */
import { useSyncExternalStore } from 'react'

/** dpr 变更回调（callback 版：CanvasSurface 在装配 effect 手动管理 teardown） */
export type DprChangeHandler = (dpr: number) => void

/**
 * 监听 dpr 变更（含首次注册），返回取消函数。经分辨率媒体查询自再注册：
 * 旧查询在 dpr 变化瞬间失配，必须换新查询继续监听。
 */
export function watchDprChanges(handler: DprChangeHandler): () => void {
    let media: MediaQueryList | null = null
    const watch = () => {
        media?.removeEventListener('change', watch)
        handler(window.devicePixelRatio || 1)
        media = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        media.addEventListener('change', watch)
    }
    watch()
    return () => media?.removeEventListener('change', watch)
}

// ---- hook 版：useSyncExternalStore 接线 ----
// 快照存模块级单值（dpr 是全局量，多 hook 同值），订阅随组件卸载注销；
// 订阅者清零时停掉媒体查询，下次订阅重新起表。

let snapshot: number | null = null
const listeners = new Set<() => void>()
let stopWatch: (() => void) | null = null

function ensureWatch(): void {
    if (stopWatch !== null) return
    stopWatch = watchDprChanges((value) => {
        if (snapshot === value) return
        snapshot = value
        for (const listener of listeners) listener()
    })
}

function subscribe(listener: () => void): () => void {
    ensureWatch()
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && stopWatch !== null) {
            stopWatch()
            stopWatch = null
        }
    }
}

/** dpr 的响应式桥（hook 版：快照值随 dpr 变更刷新，订阅随组件卸载注销） */
export function useDpr(): number {
    const getSnapshot = (): number => snapshot ?? (window.devicePixelRatio || 1)
    return useSyncExternalStore(subscribe, getSnapshot)
}
