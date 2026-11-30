import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * 像素抽样套件（spec 20261130-42ff FR-3 最小过闸形状，工单 20261130-8016）：字体
 * 物化重点页 × 三引擎独立基线。入口 `pnpm e2e:pixel`（playwright.pixel.config.ts），
 * 默认冒烟命令不跑本文件（冒烟配置对 *.pixel.spec.ts 一律忽略）。
 *
 * 断言纪律（seam 1 黑盒）：只打在页面可观察面——data-* 状态信号与 canvas 元素截图，
 * 不 import 任何发布包内部模块。基线归属由 Playwright 缺省快照名后缀
 * （{-projectName}{-platform}）承载：三引擎各对照自己的独立基线，无跨引擎共用；
 * 容差 threshold/maxDiffPixels 集中在像素配置（校准依据见其头注）。
 *
 * 运行环境口径（spec 实现决策 3）：基线与执行环境同浏览器同平台。本地跑像素层属
 * 例外路径——生成/更新基线用 `pnpm exec playwright test --config
 * playwright.pixel.config.ts --update-snapshots`，自担口径人工目验后入库；CI Linux
 * 基线生命周期接线约定见像素配置头注（接线本体归工单 20261130-93df）。
 */

const PAGE_ROOT = '[data-pixel-page]'
const CANVAS = '[data-pixel-canvas]'

/** 打开重点页并等到绘制终局信号：页面 webfont 物化完成后才绘制落信号（超时兜底
 * 在页面内，8s 竞速）——这里 20s 只兜「页面彻底没跑起来」的底，定位到哪一步红 */
async function openDrawnKeyPage(page: Page): Promise<Locator> {
    await page.goto('/pixel.html', { waitUntil: 'domcontentloaded' })
    const root = page.locator(PAGE_ROOT)
    await expect(root).toHaveAttribute('data-pixel-ready', 'drawn', { timeout: 20_000 })
    return root
}

test('字体物化：webfont 经 FontFace 物化完成后绘制，超时兜底降级可观察', async ({ page }) => {
    const root = await openDrawnKeyPage(page)
    // 只认 materialized：timeout-fallback（WebKit fonts.ready 永不 resolve 双向 bug
    // 兜底触发）与 load-failed（物化被拒）都是页面显式降级状态，到此必红
    await expect(root).toHaveAttribute('data-pixel-font', 'materialized')
})

test('像素不漂移：重点页 canvas 对照本引擎独立基线在容差内一致', async ({ page }) => {
    await openDrawnKeyPage(page)
    const canvas = page.locator(CANVAS)
    // 元素截图比对（seam 1 可观察面）：基线按 projectName+platform 独立落盘；
    // 容差 threshold/maxDiffPixels 来自像素配置（报告 §R2 校准）
    await expect(canvas).toHaveScreenshot('font-key-page.png')
})
