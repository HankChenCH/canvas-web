/**
 * TextareaField：多行文本控件（文本层内容；vue 包 fields/TextareaField.vue 同源
 * 镜像）。与 TextField 同款提交语义：实时提交 + blur 收口，输入法合成中不实时
 * 提交（中文录入预编辑串不进文档）。
 *
 * 锁定态（edit-overlay-toolbar 工单 02，会话内容独占门面）：编辑会话期 disabled
 * ——编辑框草稿是内容唯一写入门，面板字段只显示文档现值，退出后随文档通知追平。
 * controlRef 暴露根输入元素：表达式补全接线与诊断点击定位（PropertyField）。
 */
import { useRef, type ChangeEvent, type CompositionEvent, type ReactNode, type Ref } from 'react'

import type { FieldControlProps } from '../controls'
import { textareaField } from '../controlStyles'

export function TextareaField({ field, modelValue, disabled, className, onInput, onChange, controlRef }: FieldControlProps): ReactNode {
    const composingRef = useRef(false)

    function onLive(event: ChangeEvent<HTMLTextAreaElement>): void {
        const value = event.target.value
        if (composingRef.current || (event.nativeEvent as InputEvent).isComposing === true) return
        onInput(value)
    }

    function onCompositionStart(): void {
        composingRef.current = true
    }

    function onCompositionEnd(event: CompositionEvent<HTMLTextAreaElement>): void {
        composingRef.current = false
        onInput((event.target as HTMLTextAreaElement).value)
    }

    function onFinish(event: ChangeEvent<HTMLTextAreaElement>): void {
        composingRef.current = false
        onChange(event.target.value)
    }

    return (
        <textarea
            ref={controlRef as Ref<HTMLTextAreaElement> | undefined}
            className={`cn-field ${textareaField}${className !== undefined ? ` ${className}` : ""}`}
            rows={3}
            value={typeof modelValue === 'string' ? modelValue : ''}
            disabled={disabled}
            aria-label={field.label}
            onChange={onLive}
            onCompositionStart={onCompositionStart}
            onCompositionEnd={onCompositionEnd}
            onBlur={onFinish}
        />
    )
}
