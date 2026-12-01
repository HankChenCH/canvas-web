/**
 * PaddingField：内边距 CSS 风格简写控件（vue 包 fields/PaddingField.vue 同源
 * 镜像）——单按钮循环 1→2→4 值模式（1 四边一框 / 2 上下|左右两框 / 4 四框）。
 * 初始模式由数据推导（四值全等→1、上下等且左右等→2、否则→4），数据一变即重
 * 推导（不保留上次 UI 态，见 useShorthandMode）。展开复制代表值（数据不动）；
 * 收缩取代表值（上/左）立即经收口写回规整——数据不因纯 UI 操作失去一致性。
 * 提交仍是完整 Padding 对象（wire 数据面不变），面板按 mergeKey 合步：子输入
 * 实时提交、blur 收口，一次聚焦会话一步历史。
 */
import type { Padding } from '@hankchen/canvas-editor'
import type { ReactNode } from 'react'

import type { FieldDef } from '../fieldSchema'
import {
    derivePaddingMode,
    samePadding,
    shrinkPadding,
    SHORTHAND_BOXES,
    type ShorthandBox,
} from '../shorthand'
import { useShorthandMode } from '../useShorthandMode'
import type { FieldControlProps } from '../controls'
import { NumberField } from './NumberField'
import { ShorthandModeButton } from './ShorthandModeButton'

export function PaddingField({ modelValue, className, onInput, onChange }: FieldControlProps): ReactNode {
    const padding = modelValue as Padding

    const { mode, cycle: cycleMode } = useShorthandMode(
        () => padding,
        derivePaddingMode,
    )

    const boxes: readonly ShorthandBox[] = SHORTHAND_BOXES[mode]

    /** 子输入的伪字段描述：key 仅作展示标识，提交按整个 Padding 对象组装 */
    function boxField(box: ShorthandBox): FieldDef {
        return { key: ['padding', box.rep], label: box.label, control: 'number' }
    }

    /** 编辑一框：收编边同写输入值，其余边保留现值（始终组装完整 Padding 提交） */
    function patch(box: ShorthandBox, value: number, final: boolean): void {
        // 领域 Padding 逐键 readonly，组装期以可变映射副本折叠
        const next = { ...padding } as { -readonly [K in keyof Padding]: Padding[K] }
        for (const side of box.sides) next[side] = value
        if (final) onChange(next)
        else onInput(next)
    }

    /** 模式循环：展开不改数据（完整对象已覆盖高模式表达）；收缩立即写回规整 */
    function cycle(): void {
        const { from, to } = cycleMode()
        if (to < from) {
            const collapsed = shrinkPadding(padding, to)
            if (!samePadding(collapsed, padding)) onChange(collapsed)
        }
    }

    return (
        // 间距节奏与 BorderField 对齐（外层/格内均 gap-1.5、框标签定宽 w-5）：
        // 两条简写行相邻时标签与输入的列缘同线（消除内嵌行视差）
        <span className={`cn-padding flex w-full min-w-0 items-center gap-1.5${className !== undefined ? ` ${className}` : ""}`}>
            <ShorthandModeButton mode={mode} label="内边距" onCycle={cycle} />
            <span className={`grid min-w-0 flex-1 gap-1.5 ${mode === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {boxes.map((box) => (
                    <label key={box.rep} className="flex min-w-0 items-center gap-1.5">
                        <span className="w-5 shrink-0 select-none text-[10px] leading-none text-cn-muted">{box.label}</span>
                        <NumberField
                            field={boxField(box)}
                            modelValue={padding[box.rep]}
                            onInput={(value) => patch(box, value as number, false)}
                            onChange={(value) => patch(box, value as number, true)}
                            onSubCommit={() => undefined}
                        />
                    </label>
                ))}
            </span>
        </span>
    )
}
