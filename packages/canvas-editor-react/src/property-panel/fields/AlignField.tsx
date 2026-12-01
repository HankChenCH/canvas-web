/**
 * AlignField：对齐分段图标按钮组（vue 包 fields/AlignField.vue 同源镜像）——
 * Word 式按轴分排的分段控件：水平（左/中/右）、垂直（上/中/下）各一排，选中
 * 态 accent 高亮。取值域来自注册表 domain（领域常量原样引用），提交语义不变：
 * 一次点击 = 收口 = 一步历史（已选中分段不再上报，免冗余历史步）。
 *
 * 图标与悬停文案按域值映射（选型：lucide 物件对齐族——轴线所在侧即对齐侧，
 * 水平轴用竖轴线 Align*Vertical，垂直轴用横轴线 Align*Horizontal）；未知取值
 * 域退化为文字分段（注册表「宽容不告警」语义的控件侧对位）。
 *
 * 悬停提示（edit-toolbar-declutter 工票 04）：每键包 shared Tooltip，悬停/
 * 键盘聚焦出「水平：左对齐」式气泡。宫格形态不破——wrapper 继承 flex-1/
 * min-w-0（分段等宽与收缩语义原样），键内图标居中与 focus-visible ring 落键
 * 本体不动。
 */
import type { LucideIcon } from 'lucide-react'
import {
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignStartHorizontal,
    AlignStartVertical,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { HORIZONTAL_ALIGNS, VERTICAL_ALIGNS } from '@hankchen/canvas-editor'

import { PanelIcon } from '../../shared/PanelIcon'
import { Tooltip } from '../../shared/Tooltip'
import type { FieldControlProps } from '../controls'

/** 图标 + 悬停文案按「轴 × 枚举值」映射；外层键 = domain 常量 join（值相等比较，不依赖引用同一性） */
const META_BY_DOMAIN: Record<string, Record<string, { icon: LucideIcon; title: string }>> = {
    [HORIZONTAL_ALIGNS.join('.')]: {
        left: { icon: AlignStartVertical, title: '左对齐' },
        center: { icon: AlignCenterVertical, title: '居中对齐' },
        right: { icon: AlignEndVertical, title: '右对齐' },
    },
    [VERTICAL_ALIGNS.join('.')]: {
        top: { icon: AlignStartHorizontal, title: '顶对齐' },
        center: { icon: AlignCenterHorizontal, title: '居中对齐' },
        bottom: { icon: AlignEndHorizontal, title: '底对齐' },
    },
}

interface AlignOption {
    readonly value: string
    readonly icon?: LucideIcon
    readonly title: string
}

export function AlignField({ field, modelValue, className, onChange }: FieldControlProps): ReactNode {
    const current = typeof modelValue === 'string' ? modelValue : ''
    const domain = field.domain ?? []
    const meta = META_BY_DOMAIN[domain.join('.')]
    const options: readonly AlignOption[] = domain.map((value) => ({
        value,
        icon: meta?.[value]?.icon,
        title: meta?.[value] !== undefined ? `${field.label}：${meta[value].title}` : `${field.label}：${value}`,
    }))

    function pick(value: string): void {
        if (value === current) return
        onChange(value)
    }

    return (
        <span
            className={`cn-align flex h-7 min-w-0 flex-1 overflow-hidden rounded-md border border-cn-field-line bg-cn-field${className !== undefined ? ` ${className}` : ""}`}
            role="group"
            aria-label={field.label}
        >
            {/* 悬停提示逐键包 Tooltip：label 沿用「轴：值文案」组合；wrapper 继承
                flex-1/min-w-0 保宫格等宽 */}
            {options.map((option, index) => (
                <Tooltip key={option.value} label={option.title} className="min-w-0 flex-1">
                    <button
                        type="button"
                        className={`cn-align__option flex min-w-0 flex-1 items-center justify-center p-0 transition-colors duration-100 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cn-accent/40 ${
                            index > 0 ? 'border-l border-cn-field-line' : ''
                        } ${
                            option.value === current
                                ? 'cn-align__option--active bg-cn-accent-soft text-cn-accent'
                                : 'text-cn-muted hover:text-cn-fg'
                        }`}
                        aria-pressed={option.value === current}
                        onClick={(event) => {
                            event.preventDefault()
                            pick(option.value)
                        }}
                    >
                        {option.icon !== undefined ? <PanelIcon icon={option.icon} /> : <span className="truncate px-1 text-[10px] leading-none">{option.value}</span>}
                    </button>
                </Tooltip>
            ))}
        </span>
    )
}
