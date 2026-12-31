/**
 * 命中测试纯函数（工单 06，spec「渲染与交互」）：
 * 从视觉最上层向下命中——图层数组尾（后画在上）→ 头线性遍历 + 矩形包含，
 * 表格递归下钻（格内容 → 格 → 行 → 表）。盒几何与渲染模板共用
 * （resolveLayerBox + resolveChildAt，与 walkLayer 同一套推进公式），
 * 负溢出（盒出画布）照常包含，不做空间索引（图元量级小）。
 * 另含屏幕域最小命中面（命中入口按视口缩放扩张，见 hitTest）与底图豁免
 * （coversCanvas 只跳数组头全幅层的自身盒）。
 */
import { resolveChildAt, resolveLayerBox, type Canvas, type Layer, type LayerBox, type TextLayoutPolicies } from '@hankchen/canvas'

import { isLockedPath, type LayerPath } from '../shared/layerPath'

/** 半开区间包含 [x, x+w) × [y, y+h)：相邻格边界恰好归一格，零尺寸不可命中 */
function contains(box: LayerBox, x: number, y: number): boolean {
    return box.width > 0
        && box.height > 0
        && x >= box.x
        && x < box.x + box.width
        && y >= box.y
        && y < box.y + box.height
}

/**
 * 屏幕域扩张矩形包含（最小命中面）：原盒四周外扩 expand（= 最小命中屏幕像素 /
 * 视口缩放）后闭区间包含。零尺寸不可命中的契约与原包含同门——扩张救的是
 * 「看得见的极小盒」，不救零尺寸。
 */
function containsExpanded(box: LayerBox, x: number, y: number, expand: number): boolean {
    return box.width > 0
        && box.height > 0
        && x >= box.x - expand
        && x <= box.x + box.width + expand
        && y >= box.y - expand
        && y <= box.y + box.height + expand
}

/**
 * 屏幕域命中面参与门：短边 × 缩放低于最小命中屏幕像素（任一维低于命中面）才
 * 参与扩张——「看得见框、点不到层」发生在任一维低于命中面（细长条 1px 装饰线
 * 同救）。两端任一维已达命中面的大层不参与：近缘空点保持取消选中既有行为，
 * 命中面不外溢成「大层近缘必选中」。短边口径与柄聚合的长边口径相反——聚合
 * 问「整盒是否小到柄互相叠盖」，命中面问「是否存在低于命中面的一维」。
 */
function belowHitFaceOnScreen(box: LayerBox, zoom: number, thresholdScreenPx: number): boolean {
    return Math.min(box.width, box.height) * zoom < thresholdScreenPx
}

/** 最小命中屏幕像素（css px，缺省收口）：命中入口按视口缩放折算成场景扩张量 */
export const MIN_HIT_SCREEN_PX = 6

/** 命中选项：过滤集合由调用方注入（内核 ui 分支只读投影，纯函数不自取状态） */
export interface HitTestOptions {
    /**
     * 锁定根层路径集合（canvas-web-layer-lock 工单 01）：锁定的根层整子树退出
     * 命中面、命中穿透下方层，与 visible 过滤同门；与底图豁免叠加时锁优先
     * （豁免只跳自身盒，锁整子树退出）。
     */
    readonly lockedPaths?: readonly LayerPath[]
    /**
     * 视口缩放（css px / 场景 px）：提供时启用最小命中面——任一维屏幕尺寸低于
     * 命中面的图层按扩张矩形命中（「看得见框、点不到层」的极小盒与细长条可
     * 直点）；两端任一维已达命中面的大层不参与扩张，近缘空点保持取消选中。
     * 缺省不扩张，既有调用缺省行为不变。
     */
    readonly zoom?: number
    /** 最小命中屏幕像素（缺省 MIN_HIT_SCREEN_PX）：注入面供调用方收紧/放宽 */
    readonly minHitScreenPx?: number
}

/**
 * 全幅判定：底层自身盒 ⊇ 画布矩形（负溢出照算），与视口/缩放无关。
 * spec「渲染与交互」2026-09-27 拍板的底图豁免（Fabric backgroundImage 不入命中图、
 * Konva listening(false) 同构）：只作用于数组头根层——「数组按 priority 降序、
 * 头先画垫底」的叠放不变量决定了它是唯一的视觉垫底层。
 * 双消费者（canvas-background 工单 05）：命中豁免与「转为画布背景」转换门同门——
 * 判定一处收口，两处语义永不漂移。
 */
export function coversCanvas(box: LayerBox, canvasWidth: number, canvasHeight: number): boolean {
    return box.x <= 0
        && box.y <= 0
        && box.x + box.width >= canvasWidth
        && box.y + box.height >= canvasHeight
}

/** 命中候选：路径 + 命中所在盒（扩张遍历的中心距判定需要盒几何） */
interface HitCandidate {
    path: LayerPath
    box: LayerBox
}

function hitWalk(
    layer: Layer,
    path: LayerPath,
    box: LayerBox,
    x: number,
    y: number,
    policies: TextLayoutPolicies | undefined,
    skipOwnBox: boolean,
    hit: (box: LayerBox) => boolean,
): HitCandidate | null {
    // 子层后画在上：先下钻（尾→头），都未中再试自身盒（次序不动——豁免只跳自身盒）
    switch (layer.type) {
        case 'TableLayer':
            for (let i = layer.rows.length - 1; i >= 0; i -= 1) {
                const child = resolveChildAt(layer, box, 'rows', i, policies)
                if (!child) continue
                const hitChild = hitWalk(child.layer, [...path, 'rows', i], child.box, x, y, policies, false, hit)
                if (hitChild) return hitChild
            }
            break
        case 'TableRowLayer':
            for (let i = layer.cells.length - 1; i >= 0; i -= 1) {
                const child = resolveChildAt(layer, box, 'cells', i, policies)
                if (!child) continue
                const hitChild = hitWalk(child.layer, [...path, 'cells', i], child.box, x, y, policies, false, hit)
                if (hitChild) return hitChild
            }
            break
        case 'TableCellLayer':
            // 内容层与单元格同原点，最上优先
            if (layer.content) {
                const child = resolveChildAt(layer, box, 'content', 0, policies)
                if (child) {
                    const hitChild = hitWalk(child.layer, [...path, 'content'], child.box, x, y, policies, false, hit)
                    if (hitChild) return hitChild
                }
            }
            break
        case 'ImageLayer':
        case 'TextLayer':
        case 'QrCodeLayer':
        case 'TableRowTemplate':
            // 行模板子树不在 rows/cells/content 内，命中面天然为空（工票 02 穷举补臂）
            break
    }

    return !skipOwnBox && hit(box) ? { path, box } : null
}

/**
 * 场景坐标命中：返回视觉最上被中图层的路径（未中返回 null）。
 * 隐藏根层（layer-panel-ux 工单 10）与锁定根层（canvas-web-layer-lock 工单 01）
 * 整子树退出命中面——渲染端整层跳过 / 锁定层只退交互面（渲染照常），不可见/
 * 被锁定即不可点选，命中穿透其下方的层。
 *
 * 两遍判定：第一遍精确矩形包含（既有首中即返回的视觉序语义原样）；全空才进
 * 第二遍屏幕域扩张（提供视口缩放才启用，且任一维屏幕尺寸低于命中面的层才
 * 参与——两端都达命中面的大层近缘空点保持取消选中）——最小命中面救「看得见
 * 框、点不到层」的极小盒与细长条，扩张面重叠时取盒中心距命中点最近者、同距
 * 先遍历者胜（视觉序）。精确包含严格优先：原盒被点中的层不被近心扩张面夺走，
 * 普通层的叠放次序语义零变化；底图豁免（只跳自身盒）与零尺寸不可命中在两遍同门。
 */
export function hitTest(
    canvas: Canvas,
    sceneX: number,
    sceneY: number,
    policies?: TextLayoutPolicies,
    options?: HitTestOptions,
): LayerPath | null {
    const lockedPaths = options?.lockedPaths
    const rootHit = (i: number, hit: (box: LayerBox) => boolean): HitCandidate | null => {
        const layer = canvas.layers[i]!
        if (layer.visible === false) return null
        const rootPath: LayerPath = ['layers', i]
        if (lockedPaths !== undefined && isLockedPath(rootPath, lockedPaths)) return null
        const box = resolveLayerBox(layer, 0, 0, canvas.width, canvas.height, policies)
        // 全幅底层豁免只跳过自身盒测试（不能对整层 continue）：全幅底表的行/格/格内容照常可命中
        const skipOwnBox = i === 0 && coversCanvas(box, canvas.width, canvas.height)
        return hitWalk(layer, rootPath, box, sceneX, sceneY, policies, skipOwnBox, hit)
    }

    for (let i = canvas.layers.length - 1; i >= 0; i -= 1) {
        const exact = rootHit(i, (box) => contains(box, sceneX, sceneY))
        if (exact) return exact.path
    }

    const zoom = options?.zoom
    if (zoom === undefined || !(zoom > 0)) return null
    const minHitScreenPx = options?.minHitScreenPx ?? MIN_HIT_SCREEN_PX
    const expand = minHitScreenPx / zoom
    let best: HitCandidate | null = null
    let bestDistance = Infinity
    for (let i = canvas.layers.length - 1; i >= 0; i -= 1) {
        const candidate = rootHit(i, (box) => {
            // 参与门先行：两端任一维已达命中面的大层不做包含测试，直接退出扩张遍历
            return belowHitFaceOnScreen(box, zoom, minHitScreenPx) && containsExpanded(box, sceneX, sceneY, expand)
        })
        if (!candidate) continue
        // 盒中心（扩张不移动中心）距命中点最近者胜；严格更小才替换 → 同距先遍历者（视觉序）
        const distance = Math.hypot(sceneX - (candidate.box.x + candidate.box.width / 2), sceneY - (candidate.box.y + candidate.box.height / 2))
        if (distance < bestDistance) {
            best = candidate
            bestDistance = distance
        }
    }
    return best ? best.path : null
}

/**
 * 头根层盒解析（底图判定共用来料）：数组头缺失返回 null。命中豁免与「转为画布
 * 背景」转换门共用此唯一进料（同层、同参盒解析），两处几何语义永不漂移
 * （canvas-background 工单 05）。
 */
export function headRootBox(
    canvas: Canvas,
    policies?: TextLayoutPolicies,
): { layer: Layer; box: LayerBox } | null {
    const layer = canvas.layers[0]
    if (!layer) return null
    return { layer, box: resolveLayerBox(layer, 0, 0, canvas.width, canvas.height, policies) }
}

/**
 * 底图右键命中解析（canvas-background 工单 05）：豁免使头根覆盖图片层的自身盒
 * 退出正常命中面，右键菜单却要能选中它（「转为画布背景」的入口缝）——命中未中
 * 时按此解析兜底。只解析转换候选：数组头 + 图片层 + 覆盖画布（coversCanvas
 * 同门）+ 可见 + 未锁定；表达式标记与无图引用照常解析（菜单要能选中它置灰说明）。
 * 纯查询零副作用——选择落地由调用方决定。
 */
export function baseImageCandidateAt(
    canvas: Canvas,
    sceneX: number,
    sceneY: number,
    policies?: TextLayoutPolicies,
    options?: HitTestOptions,
): LayerPath | null {
    const head = headRootBox(canvas, policies)
    if (head === null || head.layer.type !== 'ImageLayer' || head.layer.visible === false) return null
    const lockedPaths = options?.lockedPaths
    if (lockedPaths !== undefined && isLockedPath(['layers', 0], lockedPaths)) return null
    if (!coversCanvas(head.box, canvas.width, canvas.height)) return null
    return contains(head.box, sceneX, sceneY) ? ['layers', 0] : null
}
