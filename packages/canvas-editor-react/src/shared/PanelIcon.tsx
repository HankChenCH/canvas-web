/**
 * <PanelIcon>：lucide 图标的面板统一封装（vue 包 shared/PanelIcon.vue 同源镜像）。
 *
 * 消费形态（tree-shake 友好）：调用方按名引入所需图标经 icon prop 注入——
 * `import { Pencil } from 'lucide-react'` → `<PanelIcon icon={Pencil} />`。
 * 封装自身不引任何 lucide 运行时符号（LucideIcon 仅类型引入，编译期擦除），
 * 构建产物只含各域实际用到的图标（按图标摇树）。
 *
 * 统一档：面板字号 11.5px 尺度 → 默认 14px；stroke-width 默认 2（lucide 的
 * 24 viewBox 设计比例，等比缩到 14px 后描边约 1.17 设备像素，观感与图标
 * 设计稿一致）。两者可 prop 覆盖，不传即全面板一致。
 *
 * 其余 props（className、color、title、data-* 等）原样透传给 lucide 图标组件
 * （lucide 图标装饰性缺省自带 aria-hidden，无障碍语义随消费方）。
 */
import type { LucideIcon } from 'lucide-react'
import type { ReactNode, SVGProps } from 'react'

export interface PanelIconProps extends SVGProps<SVGSVGElement> {
    /** lucide 图标组件（消费方按名 import，不用字符串名——摇树按引用走） */
    icon: LucideIcon
    /** 显示边长 px（默认 14：面板 11.5px 字号尺度） */
    size?: number
    /** 描边宽（viewBox 24 尺度，默认 2 = lucide 设计比例） */
    strokeWidth?: number
}

export function PanelIcon({ icon: Icon, size = 14, strokeWidth = 2, ...rest }: PanelIconProps): ReactNode {
    return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" {...rest} />
}
