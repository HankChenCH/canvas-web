/**
 * ValueTypeSegmented：数据字段取值方式分段选择器（静态 | 表达式；vue 包
 * fields/ValueTypeSegmented.vue 同源镜像）。当前态由图层 expression 标记派生
 * （面板下发 mode，本组件零本地状态）；点击非当前段上抛 change（目标态），
 * 当前段零事件（无冗余提交，不进历史）。
 *
 * 锁定态（edit-overlay-toolbar 工单 02，会话内容独占门面）：disabled 时两段
 * 均不可点（aria-disabled + 视觉降饱和），显示照常随 mode 随动——编辑会话期
 * 面板段只作显示面，模式切换唯一入口归画布 pill。
 *
 * 两段各有悬停 tooltip 解释态含义（表达式段沿用插值子集说明 {{路径}} /
 * {{$index}} / {{$root.*}}）。视觉沿用对齐分段组的令牌语言（AlignField 同款
 * tailwind 配方），提交管线不动——toggle 语义仍由面板 toggleDataMode 承担。
 */
import type { ReactNode } from 'react'

const SEGMENTS: readonly { value: 'static' | 'expression'; label: string; title: string }[] = [
    { value: 'static', label: '静态', title: '静态值：输入的字面内容直接显示在画布上' },
    {
        value: 'expression',
        label: '表达式',
        title: '表达式值：内容为插值原文，画布显示解析镜像（{{路径}} / {{$index}} / {{$root.*}}）',
    },
]

export function ValueTypeSegmented({
    mode,
    disabled,
    onChange,
}: {
    /** 当前取值方式（锁定期随会话活标志派生：null → static） */
    mode: 'static' | 'expression'
    /** 会话内容锁定：true = 不可点，显示照常随动 */
    disabled?: boolean
    onChange: (value: 'static' | 'expression') => void
}): ReactNode {
    function pick(value: 'static' | 'expression'): void {
        if (disabled === true) return
        if (value === mode) return
        onChange(value)
    }

    return (
        <span
            className={`cn-valuetype flex h-7 shrink-0 items-stretch overflow-hidden rounded-md border border-cn-field-line bg-cn-field${disabled === true ? ' opacity-60' : ''}`}
            role="group"
            aria-label="取值方式"
            aria-disabled={disabled === true ? 'true' : undefined}
        >
            {SEGMENTS.map((segment, index) => (
                <button
                    key={segment.value}
                    type="button"
                    className={`cn-valuetype__option flex items-center justify-center p-0 px-1.5 text-[10px] leading-none transition-colors duration-100 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cn-accent/40 ${
                        index > 0 ? 'border-l border-cn-field-line' : ''
                    } ${
                        segment.value === mode
                            ? 'cn-valuetype__option--active bg-cn-accent-soft text-cn-accent'
                            : 'text-cn-muted hover:text-cn-fg'
                    }`}
                    aria-pressed={segment.value === mode}
                    title={segment.value === mode ? segment.title : `${segment.title}；点击切换`}
                    data-mode-static={segment.value === 'static' ? true : undefined}
                    data-mode-expression={segment.value === 'expression' ? true : undefined}
                    disabled={disabled}
                    onClick={(event) => {
                        event.preventDefault()
                        pick(segment.value)
                    }}
                >
                    {segment.label}
                </button>
            ))}
        </span>
    )
}
