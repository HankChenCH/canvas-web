/**
 * SelectField：枚举下拉控件（水平/垂直对齐等；vue 包 fields/SelectField.vue 同
 * 源镜像）。取值域来自注册表 domain（领域常量原样引用），变更走收口（一次
 * 切换 = 一步历史）。appearance-none + 自绘箭头（箭头 svg 见 theme.css 的
 * .cn-props .cn-select）。
 */
import type { ChangeEvent, ReactNode } from 'react'

import type { FieldControlProps } from '../controls'

export function SelectField({ field, modelValue, className, onChange }: FieldControlProps): ReactNode {
    function onSelectChange(event: ChangeEvent<HTMLSelectElement>): void {
        onChange(event.target.value)
    }

    return (
        <select
            className={`cn-select ${className ?? ""} h-7 w-full min-w-0 flex-1 cursor-pointer appearance-none rounded-md border border-cn-field-line bg-cn-field py-0 pl-2 pr-6 text-[11px] leading-none text-cn-fg outline-none transition-[border-color,box-shadow] duration-100 hover:border-cn-muted/40 focus:border-cn-accent/70 focus:ring-[3px] focus:ring-cn-accent/15 disabled:cursor-not-allowed disabled:opacity-40`}
            value={typeof modelValue === 'string' ? modelValue : ''}
            onChange={onSelectChange}
        >
            {(field.domain ?? []).map((option) => (
                <option key={option} value={option}>
                    {field.optionLabels?.[option] ?? option}
                </option>
            ))}
        </select>
    )
}
