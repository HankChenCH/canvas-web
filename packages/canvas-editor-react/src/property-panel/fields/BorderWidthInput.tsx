/**
 * BorderWidthInput：边框宽度输入（vue 包 fields/BorderWidthInput.vue 同源镜像）
 * ——null（该边关）显示空串而非 0（简写模式的「空显示」契约）。草稿语义与
 * NumberField 同门：input 实时提交成形数值，''/'-' 等非法中间态不提交；blur
 * 收口并回显，非法收口回显文档值；负值/小数向零截断钳 0（提交 0 = 关闭该边，
 * 归空显示）。
 */
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'

import { numberField } from '../controlStyles'

export function BorderWidthInput({
    value,
    label,
    onInput,
    onChange,
}: {
    /** 代表边的当前宽度；null = 关（空显示） */
    value: number | null
    /** 无障碍标签（框语义如 上下/左右/上…） */
    label: string
    onInput: (value: number) => void
    onChange: (value: number) => void
}): ReactNode {
    const [draft, setDraft] = useState(value === null ? '' : String(value))
    const focusedRef = useRef(false)

    // 聚焦中的草稿是用户输入现场，外部变更（实时提交回声除外——值已一致）不打扰
    useEffect(() => {
        if (!focusedRef.current) setDraft(value === null ? '' : String(value))
    }, [value])

    function clamp(input: number): number {
        return Math.max(0, Math.trunc(input))
    }

    /** 空串/非数字串都视为未成形的输入（Number('') === 0 会把清空误提交为 0） */
    function parse(input: HTMLInputElement): number | null {
        if (input.value.trim() === '') return null
        const parsed = Number(input.value)
        return Number.isFinite(parsed) ? parsed : null
    }

    function echo(input: number | null): string {
        return input === null ? '' : String(input)
    }

    function onInputEvent(event: ChangeEvent<HTMLInputElement>): void {
        setDraft(event.target.value)
        const parsed = parse(event.target)
        if (parsed === null) return
        onInput(clamp(parsed))
    }

    /** blur 收口（双发幂等）：草稿自愈为提交值；0 = 关 → 归空显示 */
    function onFinish(event: ChangeEvent<HTMLInputElement>): void {
        focusedRef.current = false
        const parsed = parse(event.target)
        if (parsed === null) {
            setDraft(echo(value))
            return
        }
        const clamped = clamp(parsed)
        setDraft(clamped === 0 ? '' : String(clamped))
        onChange(clamped)
    }

    return (
        <input
            className={`cn-field cn-field--number min-w-0 flex-1 ${numberField}`}
            type="number"
            aria-label={label}
            min={0}
            step={1}
            placeholder="无边框"
            title="宽度归 0 即关闭该边"
            value={draft}
            onChange={onInputEvent}
            onFocus={() => {
                focusedRef.current = true
            }}
            onBlur={onFinish}
        />
    )
}
