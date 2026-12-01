import { expect, test, type Locator, type Page } from '@playwright/test'
import { qrModuleMatrix } from '@hankchen/canvas-browser-renderer'

/**
 * 像素抽样套件：QR 物化重点页（spec 20261201-1a6b 实现决策 1，工单 20261201-1d45）。
 * 入口 `pnpm e2e:pixel`；冒烟配置对 *.pixel.spec.ts 一律忽略。
 *
 * 断言纪律（seam 1 黑盒，spec 测试决策）：只打在页面可观察面——data-* 状态信号与
 * canvas 位图读取（getImageData，页内 JS 读 canvas 元素）；期望像素不来自基线，来自
 * 渲染端公开导出的模块矩阵 qrModuleMatrix（公共 API 即契约面，与像素页用
 * loadCanvasFont 同口径）逐模块推导黑/白期望色。QR 页无截图基线（强断言不经基线）。
 *
 * 强断言前提（页面负责关死不确定源，见 qrPixelPage.ts 头注）：白底不透明垫底、
 * 模块矩形整像素对齐 + 1:1 绘制零缩放（无插值无 AA）、QR 内容固定。
 * 比对预算 = 零差异（模块中心采样点距模块边缘 2px，光栅化差异无落脚点；校准记录
 * 见 playwright.pixel.config.ts 头注）。Firefox 指纹防护（RFP）开启场景的行为
 * 校准：显式红（位图读取注入噪声必然超零预算），默认 Playwright 引擎不开启 RFP，
 * 不降级——定向实测记录见工单 Progress 与像素配置头注。
 */

const PAGE_ROOT = '[data-pixel-page]'
const CANVAS = '[data-pixel-canvas]'
/** 与页面绘制内容同一常量：内容变了两边同步变（契约面同一来源） */
const QR_CONTENT = 'canvas-web e2e qr'

/** 打开重点页并等到绘制终局信号：QR 经物化装载完成后才绘制落信号（页面内
 * 物化失败落 load-failed 降级信号，断言在此红，定位到物化而不是像素） */
async function openDrawnQrPage(page: Page): Promise<Locator> {
    await page.goto('/qr.html', { waitUntil: 'domcontentloaded' })
    const root = page.locator(PAGE_ROOT)
    await expect(root).toHaveAttribute('data-pixel-ready', 'drawn', { timeout: 20_000 })
    return root
}

test('QR 物化：经渲染端物化路径装载完成后绘制，降级状态可观察', async ({ page }) => {
    const root = await openDrawnQrPage(page)
    // 只认 ok：load-failed（物化被拒）是页面显式降级状态，到此必红
    await expect(root).toHaveAttribute('data-pixel-qr', 'ok')
})

test('QR 位图逐模块一致：实测像素与模块矩阵期望零差异', async ({ page }) => {
    await openDrawnQrPage(page)

    const matrix = qrModuleMatrix(QR_CONTENT)
    // 位图后备存储读数（页内 getImageData）：整幅 data 交测试侧比对，期望推导
    // 全在测试侧（Node），页面只出实测——期望与实测分离（ref-testing 期望独立来源）
    const pixels = await page.evaluate((canvasSelector) => {
        const canvas = document.querySelector<HTMLCanvasElement>(canvasSelector)
        const ctx = canvas?.getContext('2d')
        if (!canvas || !ctx) throw new Error('QR canvas 缺失或拿不到 2d 上下文')
        return {
            width: canvas.width,
            height: canvas.height,
            data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data),
        }
    }, CANVAS)

    // 模块几何：PNG scale=4（QR_FIXED_OPTIONS），1:1 绘制 → 位图每模块恰 4×4 px，
    // 中心采样点距任何模块边缘 2px，光栅化差异无落脚点 → 预算零差异
    const modulePx = pixels.width / matrix.size
    expect(pixels.height).toBe(pixels.width)
    expect(modulePx).toBe(4)

    const mismatches: string[] = []
    for (let row = 0; row < matrix.size; row++) {
        for (let col = 0; col < matrix.size; col++) {
            const x = col * modulePx + modulePx / 2
            const y = row * modulePx + modulePx / 2
            const offset = (y * pixels.width + x) * 4
            const [r, g, b, a] = pixels.data.slice(offset, offset + 4)
            const expected = matrix.isDark(row, col) ? [0, 0, 0, 255] : [255, 255, 255, 255]
            if (r !== expected[0] || g !== expected[1] || b !== expected[2] || a !== expected[3]) {
                mismatches.push(
                    `模块 (row ${row}, col ${col}) 期望 RGB${expected.join('/')} 实测 ${r}/${g}/${b}/${a}`,
                )
            }
        }
    }
    // 失败信息直接指认模块位置（ref-testing：失败输出回答期望什么实际什么）
    expect(mismatches, mismatches.join('\n')).toEqual([])
})
