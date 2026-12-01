/**
 * NumberField：数值输入控件（vue 包 fields/NumberField.vue 同源镜像）。提交
 * 语义——input 逐次实时提交（面板按 mergeKey 合并为一步历史），blur 收口
 * （change 可重复发出，面板侧同值最终提交幂等）；integer 字段向零截断，min/
 * max 钳位（PHP intval 同门）。聚焦期间本地草稿自由编辑；''/'-'/'1e' 等非法
 * 中间态不提交（空串会被 Number 归 0，须显式排除），非法收口时回显文档值；
 * 未聚焦时的外部变更（拖动/撤销）回同步草稿。
 */
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'

import type { FieldControlProps } from '../controls'
import { numberField } from '../controlStyles'

export function NumberField({ field, modelValue, className, onInput, onChange }: FieldControlProps): ReactNode {
    const modelNumber = typeof modelValue === 'number' ? modelValue : 0
    const [draft, setDraft] = useState(String(modelNumber))
    const focusedRef = useRef(false)

    // 聚焦中的草稿是用户输入现场，外部变更（实时提交回声除外——值已一致）不打扰
    useEffect(() => {
        if (!focusedRef.current) setDraft(String(modelNumber))
    }, [modelNumber])

    function clamp(value: number): number {
        let out = field.integer === true ? Math.trunc(value) : value
        if (field.min !== undefined) out = Math.max(field.min, out)
        if (field.max !== undefined) out = Math.min(field.max, out)
        return out
    }

    /** 空串/非数字串都视为未成形的输入（Number('') === 0 会把清空误提交为 0） */
    function parse(input: HTMLInputElement): number | null {
        if (input.value.trim() === '') return null
        const parsed = Number(input.value)
        return Number.isFinite(parsed) ? parsed : null
    }

    function onInputEvent(event: ChangeEvent<HTMLInputElement>): void {
        const input = event.target
        setDraft(input.value)
        const parsed = parse(input)
        if (parsed === null) return
        onInput(clamp(parsed))
    }

    /** blur 收口：草稿自愈为钳位后的提交值；非法值回显文档值 */
    function onFinish(event: ChangeEvent<HTMLInputElement>): void {
        focusedRef.current = false
        const parsed = parse(event.target)
        if (parsed === null) {
            setDraft(String(modelNumber))
            return
        }
        const value = clamp(parsed)
        setDraft(String(value))
        onChange(value)
    }

    return (
        <input
            className={`cn-field cn-field--number ${numberField}${className !== undefined ? ` ${className}` : ""}`}
            value={draft}
            onChange={onInputEvent}
            onFocus={() => {
                focusedRef.current = true
            }}
            onBlur={onFinish}
            type="number"
            aria-label={field.label}
            min={field.min}
            max={field.max}
            step={field.step ?? (field.integer === true ? 1 : 0.1)}
        />
    )
}
