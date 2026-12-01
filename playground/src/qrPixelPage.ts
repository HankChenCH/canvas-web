import { createBrowserLoaders } from '@hankchen/canvas-browser-renderer'

/**
 * 像素抽样重点页：QR 物化（spec 20261201-1a6b 实现决策 1，工单 20261201-1d45）。
 *
 * QR 经渲染端物化路径（createBrowserLoaders().loadQr = qrDataUrl 固定选项生成 PNG
 * dataURL → Image 装载，与编辑器 QR 图层同一条装载管线）完成后 1:1 绘制；e2e 期望
 * 像素由渲染端公开导出的 qrModuleMatrix 逐模块推导（spec 20261201-1a6b 实现决策 1）。
 *
 * 强断言前提（本页负责关死不确定源）：
 * - 白底 fillRect 垫底：整幅不透明，规避 getImageData 的 premultiplied lossy；
 * - 画布尺寸 = QR 位图自然尺寸（margin 0、scale 4，模块格整像素对齐）；
 * - drawImage 不带宽高参数 = 1:1 零缩放：无插值、无 AA，模块中心采样点距模块
 *   边缘 2px，光栅化差异无落脚点 → 测试侧预算零差异；
 * - QR 内容固定：内容变了两边同步变（测试侧同款常量）。
 *
 * 状态信号（e2e 断言面，页面可观察）：data-pixel-ready="drawn" = 绘制终局；
 * data-pixel-qr = ok（物化装载成功）| load-failed（物化被拒，warn 带原因）。
 * e2e 只认 ok，其余状态断言红。
 */

/** 与 e2e 测试侧同一常量（qr-materialization.pixel.spec.ts），契约面同一来源 */
export const QR_CONTENT = 'canvas-web e2e qr'

async function main(): Promise<void> {
    const root = document.querySelector<HTMLElement>('[data-pixel-page]')
    const canvas = document.querySelector<HTMLCanvasElement>('[data-pixel-canvas]')
    const ctx = canvas?.getContext('2d')
    if (!root || !canvas || !ctx) {
        // 重点页自身的 DOM 契约破了——如实抛错，不落 drawn 信号（e2e 等待超时红）
        throw new Error('[pixel-qr] 重点页 DOM 契约破损：data-pixel-page / data-pixel-canvas 缺失或拿不到 2d 上下文')
    }

    let qrState: 'ok' | 'load-failed'
    let image: HTMLImageElement | null = null
    try {
        // 默认浏览器装载器实产 HTMLImageElement（DrawableImage 是其结构子集，给测试
        // 替身留位）——本页只跑浏览器端，收窄到具象类型取 naturalWidth（元素 width
        // 属性对无样式 detached 图片虽等于自然尺寸，但语义是布局面，不赌它）
        image = (await createBrowserLoaders().loadQr(QR_CONTENT)) as HTMLImageElement
        qrState = 'ok'
    } catch (error) {
        qrState = 'load-failed'
        console.warn(`[pixel-qr] QR 物化失败：${error instanceof Error ? error.message : String(error)}`)
    }

    if (image !== null) {
        // 白底垫底（不透明）+ 1:1 blit：画布尺寸 = 位图自然尺寸（模块格整像素对齐）
        const width = image.naturalWidth
        const height = image.naturalHeight
        canvas.width = width
        canvas.height = height
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(image, 0, 0)
    }

    root.setAttribute('data-pixel-ready', 'drawn')
    root.setAttribute('data-pixel-qr', qrState)
}

void main()
