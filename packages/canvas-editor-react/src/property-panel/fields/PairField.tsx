/**
 * PairField：两列语义行控件（vue 包 fields/PairField.vue 同源镜像）——X|Y、
 * 宽|高各占一行两列（288px 预算内紧凑）。行级标签由 PropertyField 渲染（本
 * 控件不复述，消除「尺寸 尺寸」双 label）；子字段（items）相对 pair 值对象寻
 * 址（如 shape.width），提交经 onSubCommit 上抛「图层根绝对键的伪字段描述」
 * （pairItemKey 折算），面板走既有 commit 管线分派 updateSpec——mergeKey 与
 * 拆分前的独立字段同键（sel:path:shape.width），合步语义不回归。
 *
 * 自适应 prefix：子字段带 auto 描述符时渲染「自」切换钮，开启 → 本列输入禁用
 * （一次切换 = 一步历史）。禁用态显示归面板：宽/高自适应均显示面板传入的
 * layerBoxAt 解析值（模板子树是预览盒，以斜体 + 悬停说明与文档值区分）。
 * 「自动」占位降级为盒未解析时的兜底（正常路径必有解析值）。
 */
import type { ReactNode } from 'react'

import { pairItemKey, readField, type FieldDef, type FieldDisplay } from '../fieldSchema'
import { numberField } from '../controlStyles'
import type { FieldControlProps } from '../controls'
import { NumberField } from './NumberField'

export function PairField({ field, modelValue, className, displays, onSubCommit }: FieldControlProps): ReactNode {
    const pairValue: Record<string, unknown> =
        modelValue !== null && typeof modelValue === 'object' ? (modelValue as Record<string, unknown>) : {}
    const items = field.items ?? []

    /** 自适应开关当前态（读 pair 值对象上的布尔键） */
    function isAutoOn(item: FieldDef): boolean {
        if (item.auto === undefined) return false
        const read = readField(pairValue, item.auto.key)
        return read.ok && read.value === true
    }

    /** 子字段的图层根绝对键伪描述：提交折算走 pairItemKey 公共规则 */
    function absoluteField(item: FieldDef): FieldDef {
        return { ...item, key: pairItemKey(field, item) }
    }

    /** 自适应布尔的绝对键伪描述：提交走既有 boolean updateSpec 管线 */
    function absoluteAutoField(item: FieldDef): FieldDef {
        return {
            key: [...field.key, ...(item.auto?.key ?? [])],
            label: `${item.label}自适应`,
            control: 'boolean',
        }
    }

    function commitItem(item: FieldDef, value: number, final: boolean): void {
        onSubCommit(absoluteField(item), value, final)
    }

    function toggleAuto(item: FieldDef): void {
        onSubCommit(absoluteAutoField(item), !isAutoOn(item), true)
    }

    function numberValue(item: FieldDef): number {
        const read = readField(pairValue, item.key)
        return read.ok && typeof read.value === 'number' ? read.value : 0
    }

    function displayFor(item: FieldDef): FieldDisplay | undefined {
        return displays?.[pairItemKey(field, item).join('.')]
    }

    function displayValue(item: FieldDef): string {
        const display = displayFor(item)
        return display === undefined ? '' : String(display.value)
    }

    function autoTitle(item: FieldDef): string {
        return isAutoOn(item)
            ? `${item.label}自适应：已开启（输入框禁用）`
            : `${item.label}自适应：开启后由内容决定，输入框禁用`
    }

    function disabledTitle(item: FieldDef): string {
        const display = displayFor(item)
        if (display?.preview === true) return '模板子树：预览盒尺寸（随行实例变化，非文档声明值）'
        return display !== undefined
            ? `${item.label}自适应：布局解析值（与画布选择框同源）`
            : `${item.label}自适应：已开启`
    }

    return (
        // 行级标签在 PropertyField；本根只承载两列网格
        <span className={`grid w-full min-w-0 grid-cols-2 gap-1${className !== undefined ? ` ${className}` : ""}`}>
            {items.map((item) => {
                const autoOn = isAutoOn(item)
                const display = displayFor(item)
                return (
                    <label
                        key={item.key.join('.')}
                        className="flex min-w-0 items-center gap-1"
                        title={item.auto === undefined ? item.label : undefined}
                    >
                        {/* 列标签定宽（1 字标签 X/Y/宽/高）：左右列输入框同线起步 */}
                        <span className="w-3.5 shrink-0 select-none text-[10px] leading-none text-cn-muted">{item.label}</span>
                        {item.auto !== undefined && (
                            <button
                                type="button"
                                className={`cn-props__auto-toggle shrink-0${autoOn ? ' cn-props__auto-toggle--active' : ''}`}
                                aria-pressed={autoOn}
                                title={autoTitle(item)}
                                onClick={(event) => {
                                    event.preventDefault()
                                    toggleAuto(item)
                                }}
                            >
                                自
                            </button>
                        )}
                        {!autoOn ? (
                            <NumberField
                                field={item}
                                modelValue={numberValue(item)}
                                onInput={(value) => commitItem(item, value as number, false)}
                                onChange={(value) => commitItem(item, value as number, true)}
                                onSubCommit={onSubCommit}
                            />
                        ) : (
                            <input
                                className={`cn-field cn-field--number min-w-0 flex-1 ${numberField}${display?.preview === true ? ' cn-field--preview' : ''}`}
                                type="number"
                                disabled
                                readOnly
                                aria-label={item.label}
                                value={displayValue(item)}
                                placeholder={item.auto?.placeholder ?? ''}
                                title={disabledTitle(item)}
                            />
                        )}
                    </label>
                )
            })}
        </span>
    )
}
