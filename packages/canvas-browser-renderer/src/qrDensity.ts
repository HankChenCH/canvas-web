/**
 * QR 可扫密度评估（纯函数）：消费 qr 模块的既有公开矩阵导出（qrModuleMatrix）
 * 取模块数，按盒屏幕宽度换算每模块屏幕像素并对照可扫阈值，反推建议最小盒宽。
 * 屏幕域口径与渲染端一致：屏幕尺寸 = 文档尺寸 × 当前缩放。
 *
 * 可扫阈值 2 屏幕像素/模块为经验值：ISO/IEC 18004 只规范模块结构与纠错容量，
 * 未规定屏幕/纸面的最小模块尺寸；业界扫码实践普遍把「每模块 ≥ 2px」当作屏幕
 * 呈现的绝对下限（低于此值相机取景难以稳定分辨模块），舒适区常用 4–5px/模块
 * （QR 最小尺寸指南均以 2px/模块为可扫下限、4–5px 为推荐值，如 ohmycode.net
 * 《QR Code Minimum Size》、my-qrcode-gen.com《How Small Can a QR Code Be?》）。
 * 本包取下限值——低于即不可扫风险；数值经参数注入可调（缺省收口在此）。
 */
import { qrModuleMatrix } from './qr'

/** 可扫阈值（屏幕像素/模块）：经验下限，来源见文件头注 */
export const QR_SCAN_MIN_PX_PER_MODULE = 2

/** 评估产物：模块数、每模块屏幕像素、是否低于阈值、建议最小盒宽（屏幕/文档两域） */
export interface QrScanDensity {
    /** 符号模块数（边长；margin 0 时即符号全尺寸） */
    readonly moduleCount: number
    /** 每模块屏幕像素 = 盒屏幕宽 / 模块数 */
    readonly perModulePx: number
    /** 每模块屏幕像素严格低于阈值（恰等于阈值视为可扫） */
    readonly belowScanThreshold: boolean
    /** 建议最小盒宽（屏幕像素）= 模块数 × 阈值 */
    readonly suggestedMinBoxPx: number
    /** 建议最小盒宽（文档像素）：当前缩放下反推并向上取整（保证越回阈值之上） */
    readonly suggestedMinBoxDocPx: number
}

/**
 * 评估二维码在给定盒宽与缩放下的可扫密度。boxWidth 为文档域盒宽（面板/图层
 * 声明域），乘 zoom 折算屏幕域。zoom 与阈值必须为正（视口缩放下界 5% 恒正）；
 * 空内容没有可评估的码，显式报错而不产假评估。
 */
export function assessQrScanDensity(
    value: string,
    boxWidth: number,
    zoom = 1,
    thresholdPerModulePx: number = QR_SCAN_MIN_PX_PER_MODULE,
): QrScanDensity {
    if (!(zoom > 0)) throw new RangeError(`assessQrScanDensity: zoom 必须为正，收到 ${zoom}`)
    if (!(thresholdPerModulePx > 0)) {
        throw new RangeError(`assessQrScanDensity: 阈值必须为正，收到 ${thresholdPerModulePx}`)
    }
    if (value === '') throw new RangeError('assessQrScanDensity: 空内容无可评估的二维码')
    const { size } = qrModuleMatrix(value)
    const perModulePx = (boxWidth * zoom) / size
    const suggestedMinBoxPx = size * thresholdPerModulePx
    return {
        moduleCount: size,
        perModulePx,
        belowScanThreshold: perModulePx < thresholdPerModulePx,
        suggestedMinBoxPx,
        suggestedMinBoxDocPx: Math.ceil(suggestedMinBoxPx / zoom),
    }
}
