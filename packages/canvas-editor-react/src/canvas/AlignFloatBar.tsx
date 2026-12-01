/**
 * AlignFloatBar：画布域「对齐画布」浮条（工票 20261201-fee5，vue 包
 * canvas/AlignFloatBar.vue 同源镜像；layer-align-snap 工单 02，ADR 0011）。
 *
 * 三段分组 10 键：居中×2 ｜ 贴边×4 ｜ 贴角×4（段间分隔线）。常显，未选中整条置灰
 * 禁用（键 disabled + 根 aria-disabled，布局不随选择跳变）。点击直调内核
 * `editor.alignToCanvas(选中 path, mode)`——corner 系显式传缺省边距
 * ALIGN_CORNER_MARGIN_PX（40，贴边零边距、居中无边距概念）；未选中点击空转（防御，
 * 键已 disabled）。与属性面板「盒内对齐」（写 align 字段）是两类动作，并存不回退。
 *
 * 图标与 AlignField 同族（lucide 物件对齐族，轴线所在侧即对齐侧；居中/贴边六键与
 * AlignField 取同一图标）；贴角四键 lucide 无对齐族对应物，取指向同角箭头（Arrow*
 * 系，同描边语言）。逐键 data-align-* 目验钩子（playground 自动化锚点）。
 *
 * 组件自身不含页面定位——挂载位置与浮动定位归宿主（画布顶部居中；与缩放浮条的
 * 宿主壳落位是已钉决策，两浮条不互搬）。
 */
import type { LucideIcon } from 'lucide-react'
import {
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignStartHorizontal,
    AlignStartVertical,
    ArrowDownLeft,
    ArrowDownRight,
    ArrowUpLeft,
    ArrowUpRight,
} from 'lucide-react'
import type { ReactNode } from 'react'

import {
    ALIGN_CORNER_MARGIN_PX,
    type AlignToCanvasMode,
    type EditorSession,
} from '@hankchen/canvas-editor'

import { PanelIcon } from '../shared/PanelIcon'
import { useSelection } from '../shared/useSelection'
import './alignFloatBar.css'

export interface AlignFloatBarProps {
    editor: EditorSession
}

interface AlignKey {
    readonly mode: AlignToCanvasMode
    readonly icon: LucideIcon
    readonly title: string
}

interface AlignGroup {
    readonly keys: readonly AlignKey[]
}

/** 贴角标题统一带边距提示（四角同一取值） */
const cornerTitle = (label: string): string => `贴${label}角（边距 ${ALIGN_CORNER_MARGIN_PX}px）`

/** 三段分组（键序）：居中×2 ｜ 贴边×4 ｜ 贴角×4 */
const GROUPS: readonly AlignGroup[] = [
    {
        keys: [
            { mode: 'h-center', icon: AlignCenterVertical, title: '水平居中' },
            { mode: 'v-center', icon: AlignCenterHorizontal, title: '垂直居中' },
        ],
    },
    {
        keys: [
            { mode: 'left', icon: AlignStartVertical, title: '贴左' },
            { mode: 'right', icon: AlignEndVertical, title: '贴右' },
            { mode: 'top', icon: AlignStartHorizontal, title: '贴顶' },
            { mode: 'bottom', icon: AlignEndHorizontal, title: '贴底' },
        ],
    },
    {
        keys: [
            { mode: 'corner-tl', icon: ArrowUpLeft, title: cornerTitle('左上') },
            { mode: 'corner-tr', icon: ArrowUpRight, title: cornerTitle('右上') },
            { mode: 'corner-bl', icon: ArrowDownLeft, title: cornerTitle('左下') },
            { mode: 'corner-br', icon: ArrowDownRight, title: cornerTitle('右下') },
        ],
    },
]

export function AlignFloatBar({ editor }: AlignFloatBarProps): ReactNode {
    const selection = useSelection(editor)
    const hasSelection = selection !== null

    /** 逐键 data-align-* 钩子（playground 目验自动化锚点） */
    const alignHook = (mode: AlignToCanvasMode): Record<string, string> => ({ [`data-align-${mode}`]: '' })

    function align(mode: AlignToCanvasMode): void {
        const path = selection
        if (!path) return
        if (mode.startsWith('corner-')) {
            editor.alignToCanvas(path, mode, { margin: ALIGN_CORNER_MARGIN_PX })
        } else {
            editor.alignToCanvas(path, mode)
        }
    }

    return (
        <div
            className={`cn-align-float${hasSelection ? '' : ' cn-align-float--disabled'}`}
            role="toolbar"
            aria-label="对齐画布"
            data-align-float
            aria-disabled={hasSelection ? undefined : 'true'}
        >
            {GROUPS.map((group, index) => (
                <span key={index} style={{ display: 'contents' }}>
                    {index > 0 && <span className="cn-align-float__divider" aria-hidden="true"></span>}
                    <span className="cn-align-float__group">
                        {group.keys.map((key) => (
                            <button
                                key={key.mode}
                                type="button"
                                className="cn-align-float__key"
                                disabled={!hasSelection}
                                title={key.title}
                                aria-label={key.title}
                                {...alignHook(key.mode)}
                                onClick={() => align(key.mode)}
                            >
                                <PanelIcon icon={key.icon} />
                            </button>
                        ))}
                    </span>
                </span>
            ))}
        </div>
    )
}
