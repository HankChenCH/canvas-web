import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * 像素抽样套件：图片物化重点页（spec 20261201-1a6b 实现决策 2，工单 20261201-1d45）。
 * 入口 `pnpm e2e:pixel`；冒烟配置对 *.pixel.spec.ts 一律忽略。
 *
 * 断言纪律（seam 1 黑盒）：只打在页面可观察面——data-* 状态信号与 canvas 元素截图。
 * 含插值面不进 getImageData 强断言（取证路径按素材分派，spec 实现决策 3）：
 * cover 缩放条是引擎插值面（imageSmoothingQuality 语义实现相关），走元素截图 +
 * 每引擎独立基线分档容差（spec 实现决策 2/测试决策）。
 *
 * 分档容差（分区截图方案，数值校准依据见 playwright.pixel.config.ts 头注）：
 * - 严格档 1to1 画布（1:1 blit，硬边无 AA）：maxDiffPixels 4；
 * - 放宽档 cover 画布（scale 4.5 分数源窗插值）：maxDiffPixels 400（≈ 条带像素 1%）。
 * 基线归属由 Playwright 缺省快照名后缀（{-projectName}{-platform}）承载：三引擎
 * 各对照自己的独立基线，darwin/linux 双平台按 ADR 0003 生命周期入库。
 */

const PAGE_ROOT = '[data-pixel-page]'
const STRICT_CANVAS = '[data-pixel-canvas="1to1"]'
const COVER_CANVAS = '[data-pixel-canvas="cover"]'

/** 打开重点页并等到绘制终局信号：源图物化完成后才绘制落信号 */
async function openDrawnImagePage(page: Page): Promise<Locator> {
    await page.goto('/image.html', { waitUntil: 'domcontentloaded' })
    const root = page.locator(PAGE_ROOT)
    await expect(root).toHaveAttribute('data-pixel-ready', 'drawn', { timeout: 20_000 })
    return root
}

test('图片物化：经渲染端物化路径装载完成后绘制，降级状态可观察', async ({ page }) => {
    const root = await openDrawnImagePage(page)
    // 只认 ok：load-failed（物化被拒）是页面显式降级状态，到此必红
    await expect(root).toHaveAttribute('data-pixel-image', 'ok')
})

test('图片渲染不漂移：1:1 区严格档、cover 缩放条放宽档，各对照独立基线一致', async ({ page }) => {
    await openDrawnImagePage(page)
    // 严格档：零缩放硬边 blit，预算 4 px（极小档，容个位合成噪声、拦一像素级漂移）
    await expect(page.locator(STRICT_CANVAS)).toHaveScreenshot('image-1to1-region.png', {
        maxDiffPixels: 4,
    })
    // 放宽档：插值面（分数源窗），预算 400 px ≈ 条带 432×88 = 38016 px 的 1%
    await expect(page.locator(COVER_CANVAS)).toHaveScreenshot('image-cover-strip.png', {
        maxDiffPixels: 400,
    })
})
