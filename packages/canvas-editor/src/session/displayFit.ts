/**
 * 显示适配视图变换：编辑器画布预览的第二个预览变换（模板预览之后再过本变换）。
 *
 * 只对「带表达式标记的文本层」生效——源文（表达式原文镜像）在图层盒放不下时，
 * 显示字号从设定值逐级下调至源文容纳，下限 8px；缩到下限仍放不下则保持溢出显示，
 * 容纳即设定字号（只缩不放）。图层盒几何与文档逐盒一致：autoWidth/autoHeight
 * 文本层以文档解析几何钉定（视图实例清 auto 标志、写解析值），显示字号只影响
 * 文字绘制、不影响任何盒几何——选中框、命中、gizmo、编辑浮层锚定零漂移。
 *
 * - 视图是文档的只读衍生物：未命中子树结构共享引用（引用相等即未变），输入画布
 *   不被改写、永不回写 graph——文档 wire 字节零变化。
 * - 度量/断行复用内核布局原语（textLines/lineHeightPx/layerWidth/contentWidth/…），
 *   与画布绘制同一 policies 注入值，断行不分叉；适配在文档坐标系判定，与画布
 *   缩放无关。
 * - 搜索 = 自设定字号起按 1px 步长线性递减扫描（非有限值不进扫描、起点钳制到
 *   有限上界，毒值/超大字号驱动不了无界递减），取首个容纳字号。线性下降不假设
 *   度量器随字号单调（二分会漏掉非单调度量器的首个容纳值），1px 是显示可辨的
 *   最小粒度；扫描只在溢出的标记层发生，且预览视图按文档版本 memo，常态零成本。
 */
import {
    contentHeight,
    contentWidth,
    heuristicMeasurerFactory,
    layerHeight,
    layerWidth,
    lineHeightPx,
    textLines,
    type Canvas,
    type Layer,
    type TableCellLayer,
    type TextLayer,
    type TextLayoutPolicies,
} from '@hankchen/canvas'

/** 显示字号可读下限（px）：缩到仍放不下则保持溢出显示 */
const MIN_DISPLAY_FONT_SIZE_PX = 8
/** 显示字号搜索步长（px）：线性递减扫描的最小可辨粒度 */
const SEARCH_STEP_PX = 1
/**
 * 显示字号扫描上界（px）：项目字号语义（属性面板字号 min 1 无上限声明、字号预设
 * 顶格 40、缺省 24）下取 256 覆盖海报级大字——设定字号超出时扫描起点钳制到此，
 * 毒值/超大设定值不得驱动无界递减；容纳判定区间 [下限, 上界] 语义不变
 */
const MAX_SEARCH_FONT_SIZE_PX = 256

/** 文档 → 显示适配视图：标记文本层显示字号收缩至容纳，其余子树结构共享引用 */
export function withDisplayFit(canvas: Canvas, policies?: TextLayoutPolicies): Canvas {
    let changed = false
    const layers = canvas.layers.map((layer) => {
        const next = displayFitLayer(layer, policies)
        if (next !== layer) changed = true
        return next
    })
    return changed ? { ...canvas, layers } : canvas
}

/** 逐层下钻：容器（表格行/格/格内容）递归，叶子共享引用（与预览视图家族同纪律） */
function displayFitLayer(layer: Layer, policies?: TextLayoutPolicies): Layer {
    switch (layer.type) {
        case 'TextLayer':
            return layer.expression !== null ? fitTextLayer(layer, policies) : layer
        case 'TableLayer': {
            let rowsChanged = false
            const rows = layer.rows.map((row) => {
                const next = displayFitCells(row, policies)
                if (next !== row) rowsChanged = true
                return next
            })
            return rowsChanged ? { ...layer, rows } : layer
        }
        case 'TableRowLayer':
        case 'TableRowTemplate':
            return displayFitCells(layer, policies)
        case 'TableCellLayer': {
            if (layer.content === null) return layer
            const content = displayFitLayer(layer.content, policies)
            return content === layer.content ? layer : { ...layer, content }
        }
        default:
            return layer
    }
}

/** 格序列下钻（行与行模板同构）：逐格递归内容，未变共享原引用 */
function displayFitCells<C extends { readonly cells: readonly TableCellLayer[] }>(
    layer: C,
    policies?: TextLayoutPolicies,
): C {
    let cellsChanged = false
    const cells = layer.cells.map((cell) => {
        const next = displayFitCell(cell, policies)
        if (next !== cell) cellsChanged = true
        return next
    })
    return cellsChanged ? { ...layer, cells } : layer
}

/** 单格下钻：内容层递归（内容可以是任意层型，含嵌套表格） */
function displayFitCell(layer: TableCellLayer, policies?: TextLayoutPolicies): TableCellLayer {
    if (layer.content === null) return layer
    const content = displayFitLayer(layer.content, policies)
    return content === layer.content ? layer : { ...layer, content }
}

/** 单层适配：几何钉定 → 显示字号搜索 → 组装视图实例；未变则返回原引用 */
function fitTextLayer(layer: TextLayer, policies?: TextLayoutPolicies): TextLayer {
    const needsPin = layer.shape.autoWidth || layer.shape.autoHeight
    const pinned = needsPin ? pinGeometry(layer, policies) : layer
    const displaySize = displayFontSize(pinned, policies)
    if (displaySize === layer.fontSize) return pinned
    return { ...pinned, fontSize: displaySize }
}

/** autoWidth/autoHeight 以文档解析几何钉定：清标志、写解析值——盒几何从此与字号无关 */
function pinGeometry(layer: TextLayer, policies?: TextLayoutPolicies): TextLayer {
    return {
        ...layer,
        shape: {
            ...layer.shape,
            autoWidth: false,
            autoHeight: false,
            width: layer.shape.autoWidth ? layerWidth(layer, policies) : layer.shape.width,
            height: layer.shape.autoHeight ? layerHeight(layer, policies) : layer.shape.height,
        },
    }
}

/**
 * 显示字号：自设定字号按步长递减取首个容纳字号，全不容纳回落 8px 下限；设定
 * 字号不高于下限时保持设定值（不放大）。容纳判定与绘制同一原语：
 * - autowrap 开 = 按该字号断行后行数 × 行高 ≤ 内容区高（断行盒宽即钉定后的
 *   内容区宽，textLines 内部同式求值）；
 * - autowrap 关 = 单行度量宽 ≤ 内容区宽。
 */
function displayFontSize(layer: TextLayer, policies?: TextLayoutPolicies): number {
    const setSize = layer.fontSize
    // 非有限字号不进扫描：wire 数字域可注入 Infinity（1e999 经 JSON.parse）与
    // NaN/−Infinity，原样保持设定字号（不放大不兜底）——毒值驱动递减即恒真循环
    if (!Number.isFinite(setSize) || setSize <= MIN_DISPLAY_FONT_SIZE_PX) return setSize
    const fitsAt = layer.autowrap ? wrapFitsAt(layer, policies) : singleLineFitsAt(layer, policies)
    // 设定字号超扫描上界时先验「容纳即设定字号」（只缩不放对一切有限值成立）；
    // 扫描起点钳制到有限上界，超大有限值同样进不了无界递减
    if (setSize > MAX_SEARCH_FONT_SIZE_PX && fitsAt(setSize)) return setSize
    const upper = Math.min(Math.trunc(setSize), MAX_SEARCH_FONT_SIZE_PX)
    for (let size = upper; size > MIN_DISPLAY_FONT_SIZE_PX; size -= SEARCH_STEP_PX) {
        if (fitsAt(size)) return size
    }
    return MIN_DISPLAY_FONT_SIZE_PX
}

/** autowrap 开的容纳判定：候选字号下断行行数 × 行高不超过钉定内容区高 */
function wrapFitsAt(layer: TextLayer, policies?: TextLayoutPolicies): (size: number) => boolean {
    const heightLimit = contentHeight(layer, policies)
    return (size) => {
        const candidate: TextLayer = { ...layer, fontSize: size }
        return textLines(candidate, policies).length * lineHeightPx(candidate) <= heightLimit
    }
}

/** autowrap 关的容纳判定：候选字号下单行度量宽不超过钉定内容区宽 */
function singleLineFitsAt(layer: TextLayer, policies?: TextLayoutPolicies): (size: number) => boolean {
    const widthLimit = contentWidth(layer, policies)
    const measurerFactory = policies?.measurerFactory ?? heuristicMeasurerFactory
    return (size) => measurerFactory(layer.font, size).measure(layer.text) <= widthLimit
}
