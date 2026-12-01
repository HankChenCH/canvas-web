/**
 * useTransientFeedback：状态栏瞬时反馈的跨域单例。
 *
 * 模块级外部 store 即单例：包内动作直写、状态栏（status-bar 域，后续工票镜像）
 * 读取显示——域间禁横引，收口 shared。来源是包内自身的降级反馈（当前来源 =
 * canvas 埳拖文件入画布在 canUpload=false 时被忽略的提示、useShortcuts 武装
 * 动作的操作方式提示），与宿主注入的长驻文案并存：宿主文案优先，包内瞬时文案
 * 补位。瞬时语义 = show 后数秒自动清空。订阅经 useSyncExternalStore 接线。
 */
import { useSyncExternalStore } from 'react'

/** 瞬时反馈驻留时长：动作结果一瞥即逝，不与宿主长驻文案争位 */
const FEEDBACK_TTL_MS = 4000

let message = ''
let clearTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

function setMessage(value: string): void {
    if (message === value) return
    message = value
    for (const listener of listeners) listener()
}

function cancelTimer(): void {
    if (clearTimer !== null) {
        clearTimeout(clearTimer)
        clearTimer = null
    }
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

const getSnapshot = (): string => message

export interface TransientFeedback {
    /** 当前瞬时文案（空串 = 无） */
    readonly message: string
    /** 显示一条瞬时反馈（替换前一条并重置驻留计时） */
    show(text: string): void
    /** 立即清除当前文案（取消驻留计时） */
    clear(): void
}

export function useTransientFeedback(): TransientFeedback {
    const current = useSyncExternalStore(subscribe, getSnapshot)
    return {
        message: current,
        show: (text: string) => {
            cancelTimer()
            setMessage(text)
            clearTimer = setTimeout(() => {
                setMessage('')
                clearTimer = null
            }, FEEDBACK_TTL_MS)
        },
        clear: () => {
            cancelTimer()
            setMessage('')
        },
    }
}
