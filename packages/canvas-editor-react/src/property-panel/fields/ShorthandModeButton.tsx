/**
 * ShorthandModeButton：简写控件的单按钮模式循环钮（vue 包
 * fields/ShorthandModeButton.vue 同源镜像）——1→2→4 值模式循环，图标按当前模
 * 式递进（一方框 → 上下两分 → 四宫），悬停文案说明当前态与下一态。纯展示件：
 * 点击只上抛 cycle，模式状态与迁移提交归宿主控件。
 */
import { Grid2x2, Square, SquareSplitVertical } from 'lucide-react'
import type { ReactNode } from 'react'

import { PanelIcon } from '../../shared/PanelIcon'
import type { ShorthandMode } from '../shorthand'

const MODE_META: Record<ShorthandMode, { icon: typeof Square; title: string }> = {
    1: { icon: Square, title: '统一值' },
    2: { icon: SquareSplitVertical, title: '上下/左右' },
    4: { icon: Grid2x2, title: '四边独立' },
}

export function ShorthandModeButton({ mode, label, onCycle }: { mode: ShorthandMode; label: string; onCycle: () => void }): ReactNode {
    const meta = MODE_META[mode]
    const title = `${label}：${meta.title}（点击切换值模式）`
    return (
        <button
            type="button"
            className="cn-props__mode-toggle shrink-0"
            aria-label={title}
            title={title}
            onClick={(event) => {
                event.preventDefault()
                onCycle()
            }}
        >
            <PanelIcon icon={meta.icon} size={12} />
        </button>
    )
}
