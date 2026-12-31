/**
 * QR 密度提示的文案装配（呈现镜像，vue 包 qrDensityHint 同构镜像）：判定数据
 * 全部来自内核再出口的共享评估纯函数（渲染端单点，双绑定共用），本模块只决定
 * 「何时呈现」与「文案长什么样」，不承载密度算法。
 *
 * 呈现门：仅 QR 层的静态值评估——表达式态（数据绑定）的实际内容运行时才解析，
 * 模板串不是码内容，静态评估只会误报；空值无码可评；盒未解析不评。建议数值取
 * 文档域（suggestedMinBoxDocPx），作者可直接填进面板宽度字段。
 */
import {
    QR_SCAN_MIN_PX_PER_MODULE,
    assessQrScanDensity,
    type Layer,
    type LayerBox,
} from '@hankchen/canvas-editor'

/** QR 层密度不足时的面板提示文案；未选中/可扫/非 QR/表达式态/空值/盒未解析/出不了码返回 null */
export function qrDensityHint(layer: Layer | null, box: LayerBox | null, zoom: number): string | null {
    if (layer === null) return null
    if (layer.type !== 'QrCodeLayer') return null
    if (layer.expression !== null || layer.value === '' || box === null) return null
    let density: ReturnType<typeof assessQrScanDensity>
    try {
        density = assessQrScanDensity(layer.value, box.width, zoom)
    } catch {
        // 超容量等内容出不了码，评估底层生成同抛（物化端同场景按 failed 态处理）：
        // 呈现面降级无提示，异常不得进面板渲染路径
        return null
    }
    if (!density.belowScanThreshold) return null
    return (
        `模块密度不足：每模块约 ${density.perModulePx.toFixed(2)}px，低于 ` +
        `${QR_SCAN_MIN_PX_PER_MODULE}px/模块可扫阈值，扫码可能失败；建议盒宽 ≥ ${density.suggestedMinBoxDocPx}`
    )
}
