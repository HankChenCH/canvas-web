import { defineConfig } from '@playwright/test'

/**
 * e2e 配置（spec 20261130-42ff 实现决策 2）：被测载体 = playground（vite dev 起
 * 停归 webServer），测试经 URL 驱动真实页面（seam 1 黑盒）。本地默认三引擎全跑，
 * `--project=chromium` 可单跑；引擎二进制缺失由 global-setup 指名报错，不静默跳过。
 * 失败留痕：失败步骤截图 + trace（retain-on-failure）落 test-results/。
 * 视口固定 1280×800 + deviceScaleFactor 1：布局与命中坐标在三引擎下一致。
 */
const PORT = 5173
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
    testDir: './tests',
    // 像素抽样层不进默认命令（spec 20261130-42ff 实现决策 3）：默认只跑冒烟层，
    // 像素层经显式开关 playwright.pixel.config.ts（pnpm e2e:pixel）运行
    testIgnore: '**/*.pixel.spec.ts',
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: BASE_URL,
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1,
        // 失败留痕（ref-testing e2e 细则 5）：失败步骤截图 + 全程 trace
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
    globalSetup: './global-setup.ts',
    webServer: {
        command: `pnpm --filter playground exec vite --port ${PORT} --strictPort`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
    },
    projects: [
        // channel 'chromium' = 捆绑 Chromium 的官方新无头模式（不用独立 headless
        // shell 二进制）；CI 侧 `install --with-deps` 两者都会装上，配置不冲突
        { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
        // network.proxy.type=0 = 直连（macOS 系统代理开启时 Firefox 默认跟随，
        // 会把 localhost dev server 请求转出去拿 502；Chromium/WebKit 不跟随）
        {
            name: 'firefox',
            use: {
                browserName: 'firefox',
                launchOptions: { firefoxUserPrefs: { 'network.proxy.type': 0 } },
            },
        },
        { name: 'webkit', use: { browserName: 'webkit' } },
    ],
})
