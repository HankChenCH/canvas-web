/**
 * BooleanField：开关控件（autoWidth/autoHeight/autowrap；vue 包
 * fields/BooleanField.vue 同源镜像），shadcn Switch 形态——原生 checkbox
 * （sr-only）+ peer 联动的轨道/滑块，无运行时依赖。切换走收口（一次切换 =
 * 一步历史）。
 *
 * change 后同步回写 DOM checked：内核可能把标志归一回原值（工单 12 的格
 * autoHeight 采纳语义——开 → 采纳内容高后固化回 false），此时 props.modelValue
 * 未变（false → false），React 的受控 diff 也不补 DOM 补丁，原生点击留下的
 * checked 与文档背离；effect 每渲染同步保证开关显示恒等于文档（vue 版
 * watchEffect 同语义）。
 */
import { useEffect, useRef, type ChangeEvent, type ReactNode } from 'react'

import type { FieldControlProps } from '../controls'

export function BooleanField({ field, modelValue, className, onChange }: FieldControlProps): ReactNode {
    const checked = modelValue === true
    const inputRef = useRef<HTMLInputElement | null>(null)

    /**
     * props 驱动的值变更（撤销/重做、切换选中层）与切换后的文档回声（含「开
     * → 固化回 false」的采纳语义）都走本同步：DOM checked 恒等于文档。
     */
    useEffect(() => {
        if (inputRef.current !== null) inputRef.current.checked = checked
    })

    function onChecked(event: ChangeEvent<HTMLInputElement>): void {
        onChange(event.target.checked)
    }

    return (
        <label className={`cn-bool relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center${className !== undefined ? ` ${className}` : ""}`}>
            <input
                ref={inputRef}
                className="cn-bool__input peer sr-only"
                type="checkbox"
                defaultChecked={checked}
                aria-label={field.label}
                onChange={onChecked}
            />
            <span className="absolute inset-0 rounded-full border border-cn-field-line bg-cn-field transition-colors duration-150 peer-checked:border-cn-accent/60 peer-checked:bg-cn-accent/30 peer-focus-visible:ring-[3px] peer-focus-visible:ring-cn-accent/20"></span>
            <span className="relative mx-0.5 size-3 rounded-full bg-cn-muted shadow-sm transition-transform duration-150 peer-checked:translate-x-3 peer-checked:bg-cn-accent"></span>
        </label>
    )
}
