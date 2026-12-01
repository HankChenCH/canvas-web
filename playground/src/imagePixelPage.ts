import { createBrowserLoaders } from '@hankchen/canvas-browser-renderer'

/**
 * 像素抽样重点页：图片物化（spec 20261201-1a6b 实现决策 2，工单 20261201-1d45）。
 *
 * 源图经渲染端物化路径（createBrowserLoaders().loadImage = Image + crossOrigin
 * 装载，与编辑器图片图层同一条装载管线）完成后分两块画布绘制，断言走元素截图
 * 分档容差（spec 测试决策：取证路径按素材分派——含插值面不进强断言）：
 * - 严格档 [data-pixel-canvas="1to1"]：源图 1:1 blit（零缩放零插值，硬边无 AA），
 *   容差收紧（maxDiffPixels 4，校准依据见 playwright.pixel.config.ts 头注）；
 * - 放宽档 [data-pixel-canvas="cover"]：cover 拟合缩放条（scale 4.5 = 432/96，
 *   分数源窗 → 引擎插值，imageSmoothingQuality 语义实现相关）——容差放宽
 *   （maxDiffPixels 400 ≈ 条带像素的 1%）。
 *
 * 源图确定性：内嵌 base64 PNG 字面量（96×48 RGBA 硬色块：上半蓝/绿对分、中段
 * 浅灰、底部深灰条；无 AA、全不透明）——免网络依赖，内容不随时间/环境漂移。
 * （生成脚本一次性用后即弃：.scratch/makeImagePng.mjs，不进仓库。）
 *
 * 状态信号（e2e 断言面）：data-pixel-ready="drawn"；data-pixel-image = ok | load-failed。
 */

/** 96×48 确定性源图（RGBA，硬色块；生成脚本见文件头注） */
const SOURCE_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAGAAAAAwCAYAAADuFn/PAAAAoklEQVR4nO3RQREDMQwEQVMwkiBLHYzwCoLAuOcxcGCsVOrHEJher+t3Ovf+flq30gMBFJgIoHHpgQAKTATQOAAAAMQnAmhceiCAAhMBNA4AAADxiQAalx4IoMBEAI0DAABAfCKAxqUHAigwEUDj1v3cR7kAAJgdAACzAwBgdgAAzA4AgNkBADA7AABmByANsPc+ygUAwOwAAJgdAACzAxDuD+tvK+CZsWp5AAAAAElFTkSuQmCC'

/** cover 拟合（产品 cover 几何同式：scale = max，源窗居中裁剪，目标矩形整数对齐） */
function drawCover(
    ctx: CanvasRenderingContext2D,
    image: HTMLImageElement,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
): void {
    const scale = Math.max(dw / image.naturalWidth, dh / image.naturalHeight)
    const srcW = dw / scale
    const srcH = dh / scale
    const srcX = (image.naturalWidth - srcW) / 2
    const srcY = (image.naturalHeight - srcH) / 2
    ctx.drawImage(image, srcX, srcY, srcW, srcH, dx, dy, dw, dh)
}

async function main(): Promise<void> {
    const root = document.querySelector<HTMLElement>('[data-pixel-page]')
    const strictCanvas = document.querySelector<HTMLCanvasElement>('[data-pixel-canvas="1to1"]')
    const coverCanvas = document.querySelector<HTMLCanvasElement>('[data-pixel-canvas="cover"]')
    const strictCtx = strictCanvas?.getContext('2d')
    const coverCtx = coverCanvas?.getContext('2d')
    if (!root || !strictCanvas || !coverCanvas || !strictCtx || !coverCtx) {
        throw new Error('[pixel-image] 重点页 DOM 契约破损：data-pixel-page / 两块 data-pixel-canvas 缺失或拿不到 2d 上下文')
    }

    let imageState: 'ok' | 'load-failed'
    let image: HTMLImageElement | null = null
    try {
        // 默认浏览器装载器实产 HTMLImageElement（DrawableImage 是其结构子集）——
        // 本页只跑浏览器端，收窄到具象类型取 naturalWidth/Height 参与 cover 几何
        image = (await createBrowserLoaders().loadImage(
            `data:image/png;base64,${SOURCE_PNG_BASE64}`,
        )) as HTMLImageElement
        imageState = 'ok'
    } catch (error) {
        imageState = 'load-failed'
        console.warn(`[pixel-image] 图片物化失败：${error instanceof Error ? error.message : String(error)}`)
    }

    if (image !== null) {
        // 严格档：1:1 blit（白底垫底保持整幅不透明）
        strictCtx.fillStyle = '#ffffff'
        strictCtx.fillRect(0, 0, strictCanvas.width, strictCanvas.height)
        strictCtx.drawImage(image, 0, 0)
        // 放宽档：白底 + 8px 白边距内 cover 缩放条（目标 432×88 @ (24,8)，整数边）
        coverCtx.fillStyle = '#ffffff'
        coverCtx.fillRect(0, 0, coverCanvas.width, coverCanvas.height)
        drawCover(coverCtx, image, 24, 8, 432, 88)
    }

    root.setAttribute('data-pixel-ready', 'drawn')
    root.setAttribute('data-pixel-image', imageState)
}

void main()
