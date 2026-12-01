/**
 * useShorthandMode：简写控件的模式状态机（vue 包 useShorthandMode 同源镜像）——
 * 模式 = 数据推导为基 + 循环点击的会话内覆盖。覆盖跟着「这一份数据」走：模型
 * 值对象引用一变（图层切换/撤销/任何触及该字段的提交回声）覆盖即失效，回落
 * 推导值（不保留上次 UI 态）；纯 UI 循环与无关字段编辑不动该字段引用，覆盖
 * 保留。
 *
 * React 接线：覆盖随渲染期值引用比对失效（官方「adjusting state on props」
 * 模式——引用一变即置 null，同一次渲染内回落推导值，无双渲染抖动）。
 */
import { useRef, useState } from 'react'

import { nextShorthandMode, type ShorthandMode } from './shorthand'

export function useShorthandMode<T>(
    /** 模型值切片（引用比较决定覆盖是否失效）；每次渲染取现值 */
    getValue: () => T,
    /** 初始/回落模式的数据推导（derivePaddingMode / deriveBorderMode） */
    derive: (value: T) => ShorthandMode,
): {
    /** 当前生效模式：覆盖优先，回落推导 */
    mode: ShorthandMode
    /**
     * 循环 1→2→4→1 并登记覆盖；返回迁移前后模式——收缩（to < from）时的
     * 取代表值写回规整由调用方提交（padding/border 形态不同，各自上抛）
     */
    cycle: () => { from: ShorthandMode; to: ShorthandMode }
} {
    const value = getValue()
    const [overrideMode, setOverrideMode] = useState<ShorthandMode | null>(null)
    const prevValueRef = useRef<T>(value)
    if (prevValueRef.current !== value) {
        prevValueRef.current = value
        setOverrideMode(null) // 渲染期调整（React 官方模式）：本渲染直接回落推导
    }

    const derivedMode = derive(value)
    const mode = overrideMode ?? derivedMode

    function cycle(): { from: ShorthandMode; to: ShorthandMode } {
        const from = mode
        const to = nextShorthandMode(from)
        setOverrideMode(to)
        return { from, to }
    }

    return { mode, cycle }
}
