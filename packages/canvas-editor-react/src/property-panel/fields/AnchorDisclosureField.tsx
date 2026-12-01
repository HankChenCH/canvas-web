/**
 * AnchorDisclosureField：锚点折叠区（vue 包 fields/AnchorDisclosureField.vue
 * 同源镜像）。锚点是块级字段——默认收起为一行标题（标题 + 9 点微缩图点亮当前
 * 锚点 + 折叠箭头），展开才是九宫选择器（原 AnchorField 形态原样保留）。开合
 * 状态住内核 store ui 分支（会话内记忆），面板桥接 expanded / onToggle，本组
 * 件不自持状态、零持久化。九宫提交语义不变：点击即最终提交（一次点击 = 一步
 * 历史）。
 */
import { ANCHORS, type Anchor } from '@hankchen/canvas-editor'
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { PanelIcon } from '../../shared/PanelIcon'
import type { FieldControlProps } from '../controls'

/** 微缩图 3×3 网格坐标（含单词形态：top/left/right/center 按包含词判行/列） */
const DOTS = Array.from({ length: 9 }, (_, i) => ({ index: i, cx: 4 + (i % 3) * 8, cy: 4 + Math.floor(i / 3) * 8 }))

export function AnchorDisclosureField({ field, modelValue, className, expanded, onToggle, onChange }: FieldControlProps): ReactNode {
    const anchor = modelValue as Anchor

    /** 当前锚点的点亮下标（行优先，top-left → 0 … bottom-right → 8）；逐点消费 */
    const activeDot = (() => {
        const row = anchor.includes('top') ? 0 : anchor.includes('bottom') ? 2 : 1
        const col = anchor.includes('left') ? 0 : anchor.includes('right') ? 2 : 1
        return row * 3 + col
    })()

    return (
        <span className={`block${className !== undefined ? ` ${className}` : ""}`}>
            <button
                type="button"
                className="cn-anchor-disclosure__header flex w-full items-center justify-between gap-2"
                aria-expanded={expanded === true}
                title={expanded === true ? '收起锚点' : `锚点：${anchor}（点击展开调整）`}
                onClick={onToggle}
            >
                <span className="cn-prop-field__label shrink-0 select-none truncate text-[11px] leading-none text-cn-muted">
                    {field.label}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                    {/* 收起态锚点摘要：9 点微缩图，当前锚点点亮 */}
                    <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
                        {DOTS.map((dot) => (
                            <circle
                                key={dot.index}
                                cx={dot.cx}
                                cy={dot.cy}
                                r={dot.index === activeDot ? 3.2 : 2.2}
                                className={dot.index === activeDot ? 'fill-cn-accent' : 'fill-cn-muted/35'}
                            />
                        ))}
                    </svg>
                    <PanelIcon
                        icon={ChevronDown}
                        className={`text-cn-muted transition-transform duration-150${expanded === true ? ' rotate-180' : ''}`}
                    />
                </span>
            </button>
            {expanded === true && (
                <span className="mt-2 flex justify-end">
                    <span className="cn-anchor grid w-[66px] shrink-0 grid-cols-3 gap-[3px]" role="group" aria-label="九宫锚点">
                        {ANCHORS.map((candidate) => (
                            <button
                                key={candidate}
                                type="button"
                                className={`cn-anchor__cell relative aspect-square min-w-0 rounded-[4px] border p-0 transition-colors duration-100 ${
                                    candidate === anchor
                                        ? 'cn-anchor__cell--active border-cn-accent bg-cn-accent shadow-(--cn-accent-glow)'
                                        : 'border-cn-field-line bg-cn-field hover:border-cn-muted/50'
                                }`}
                                aria-pressed={candidate === anchor}
                                title={candidate}
                                onClick={() => onChange(candidate)}
                            ></button>
                        ))}
                    </span>
                </span>
            )}
        </span>
    )
}
