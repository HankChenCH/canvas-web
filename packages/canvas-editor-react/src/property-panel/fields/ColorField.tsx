/**
 * ColorField：颜色控件（vue 包 fields/ColorField.vue 同源镜像）——文本输入保留
 * 任意 CSS 色串能力（契约里颜色是字符串，rgba()/命名色都合法），原生取色器
 * 提供快捷拾色（只吐 #rrggbb）。nullable 字段（背景色）以复选框表达 null 语义。
 * 取色器拖动实时提交（合步），文本输入/启停切换走 blur 收口。
 */
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'

import type { FieldControlProps } from '../controls'
import { colorSwatch, fieldBase } from '../controlStyles'

const FALLBACK_HEX = '#000000'

function toHex(value: string | null): string {
    return value !== null && /^#[0-9a-fA-F]{6}$/.test(value) ? value : FALLBACK_HEX
}

export function ColorField({ field, modelValue, className, onInput, onChange }: FieldControlProps): ReactNode {
    const model = typeof modelValue === 'string' ? modelValue : null

    /** 启用态 = 非 null；取色器只认 #rrggbb，非 hex 色串回退黑（文本框仍显示原串） */
    const [enabled, setEnabled] = useState(model !== null)
    const [swatchHex, setSwatchHex] = useState(toHex(model))
    const swatchHexRef = useRef(swatchHex)
    swatchHexRef.current = swatchHex

    useEffect(() => {
        setEnabled(model !== null)
        if (model !== null) setSwatchHex(toHex(model))
    }, [model])

    /** 启停切换 = 结构变化，走 blur 收口（一步历史） */
    function onToggle(event: ChangeEvent<HTMLInputElement>): void {
        const checked = event.target.checked
        setEnabled(checked)
        if (!checked) {
            onChange(null)
            return
        }
        onChange(swatchHexRef.current)
    }

    /** 取色器拖动：实时提交（input），blur 收口由原生事件走 onSwatchFinish */
    function onSwatchLive(event: ChangeEvent<HTMLInputElement>): void {
        const value = event.target.value
        setSwatchHex(value)
        onInput(value)
    }

    function onSwatchFinish(event: ChangeEvent<HTMLInputElement>): void {
        const value = event.target.value
        setSwatchHex(value)
        onChange(value)
    }

    /** 文本输入：blur 整段收口；清空 = nullable 时置 null，否则保留 */
    function onTextFinish(event: ChangeEvent<HTMLInputElement>): void {
        const raw = event.target.value.trim()
        if (raw === '') {
            if (field.nullable === true) onChange(null)
            return
        }
        setSwatchHex(toHex(raw))
        onChange(raw)
    }

    // 非受控 + key 重同步（vue 版 :value=model + @change 的对位）：键入期
    // 文档值不变则不打扰输入现场（自由编辑），blur 收口后按文档值重挂回显
    const textDraftRef = useRef<HTMLInputElement | null>(null)
    const textValue = model ?? ''

    return (
        <span className={`cn-color flex min-w-0 flex-1 items-center gap-1.5${className !== undefined ? ` ${className}` : ""}`}>
            {field.nullable === true && (
                <input
                    className="cn-color__toggle size-3.5 shrink-0 cursor-pointer accent-cn-accent"
                    type="checkbox"
                    title="启用颜色"
                    checked={enabled}
                    onChange={onToggle}
                />
            )}
            <input
                className={`cn-color__swatch ${colorSwatch}`}
                type="color"
                value={swatchHex}
                disabled={!enabled}
                onChange={onSwatchLive}
                onBlur={onSwatchFinish}
            />
            <input
                ref={textDraftRef}
                key={`${textValue}:${enabled ? 'on' : 'off'}`}
                className={`cn-color__text min-w-0 flex-1 ${fieldBase}`}
                type="text"
                defaultValue={textValue}
                disabled={!enabled}
                placeholder="无"
                onBlur={onTextFinish}
            />
        </span>
    )
}
