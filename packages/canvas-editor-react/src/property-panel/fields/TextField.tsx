/**
 * TextField：单行文本控件（字体引用、图片资源地址等；vue 包 fields/TextField.vue
 * 同源镜像）。实时提交（面板按 mergeKey 合步）+ blur 收口；输入法合成中
 * （isComposing）不实时提交，合成结束/收口时整段提交——与内核文本编辑的 IME
 * 守卫同款语义。非空校验（field.nonEmpty，spec §2.4 P4）：空提交被控件拦截
 * （不上抛）并标错（红框），键入非空即恢复——空串永不落库。
 *
 * React 事件映射：文本域的 onChange = 每次 input（实时合步）；收口语义挂
 * onBlur（原生 change 的 blur 时刻）——与 vue 版 @input 实时 + @change 收口
 * 同构。
 */
import { useRef, useState, type ChangeEvent, type CompositionEvent, type ReactNode } from 'react'

import type { FieldControlProps } from '../controls'
import { textField } from '../controlStyles'

export function TextField({ field, modelValue, className, onInput, onChange }: FieldControlProps): ReactNode {
    const composingRef = useRef(false)
    /** 非空拦截期的本地标错态：纯视觉，不进文档（modelValue 保持旧值） */
    const [invalid, setInvalid] = useState(false)

    function blocked(value: string): boolean {
        if (field.nonEmpty !== true) return false
        if (value.trim() === '') {
            setInvalid(true)
            return true
        }
        setInvalid(false)
        return false
    }

    function onLive(event: ChangeEvent<HTMLInputElement>): void {
        const value = event.target.value
        // 合成中的预编辑串不进文档；isComposing 兼容位兜底非标实现
        if (composingRef.current || (event.nativeEvent as InputEvent).isComposing === true) return
        if (blocked(value)) return
        onInput(value)
    }

    function onCompositionStart(): void {
        composingRef.current = true
    }

    function onCompositionEnd(event: CompositionEvent<HTMLInputElement>): void {
        composingRef.current = false
        const value = (event.target as HTMLInputElement).value
        if (blocked(value)) return
        onInput(value)
    }

    function onFinish(event: ChangeEvent<HTMLInputElement>): void {
        composingRef.current = false
        const value = event.target.value
        if (blocked(value)) return
        onChange(value)
    }

    return (
        <input
            className={`cn-field ${textField}${invalid ? ' cn-field--invalid' : ''}${className !== undefined ? ` ${className}` : ''}`}
            type="text"
            value={typeof modelValue === 'string' ? modelValue : ''}
            placeholder={field.placeholder}
            aria-label={field.label}
            onChange={onLive}
            onCompositionStart={onCompositionStart}
            onCompositionEnd={onCompositionEnd}
            onBlur={onFinish}
        />
    )
}
