import { defineConfig } from '@playwright/test'

/**
 * 像素抽样层配置（spec 20261130-42ff 实现决策 3/5，工单 20261130-8016）：与冒烟层
 * 分开可跑——入口是显式开关 `pnpm e2e:pixel`（本配置）；默认命令 `pnpm e2e`（冒烟
 * 配置 playwright.config.ts 对 *.pixel.spec.ts 一律忽略）不碰像素层。
 *
 * 基线机制（官方机制即按浏览器×平台分基线，调研报告来源 16）：快照名由 Playwright
 * 缺省模板自动落 `{arg}{-projectName}{-platform}` 后缀，三引擎各对照自己的独立
 * 基线文件，无跨引擎共用——基线落 e2e/tests/font-materialization.pixel.spec.ts-snapshots/。
 *
 * CI Linux runner 的基线生命周期接线约定（CI 步骤本体归工单 20261130-93df，此处只
 * 说清口径）：基线必须与执行环境同浏览器同平台（官方警告），即 CI 用 `-linux` 后缀
 * 基线、与本仓库现在入库的 `-darwin`（本地例外路径生成）互不通用。缺基线行为（源码
 * 核实 @playwright/test 1.64.1 expect.js handleMissing，无 CI 分支）：actual 总会被
 * 写到基线路径——不传 `--update-snapshots`（default 模式）时测例仍记失败（softError，
 * CI 红），传了（missing 模式）则记通过。接线方式 = CI 首跑以 `pnpm e2e:pixel
 * --update-snapshots` 生成 `-linux` 基线，工件回收人工目验后提交入库；此后常规
 * `pnpm e2e:pixel` 进入纯比对模式。runner 升级（引擎/字体环境变化）视为换执行
 * 环境：按官方口径重新生成对应平台基线并入库，不做跨环境静默沿用。
 *
 * 容差（threshold/maxDiffPixels，校准依据见报告 §R2）：基线已按引擎独立后，跨引擎
 * 文本光栅化差异被基线隔离吃掉；余下风险 = 同引擎 run-to-run 抖动。对策双轨——
 * 画面只画 fill 不画 stroke（Gecko stroke AA 逐次抖动实录 WPT#63057，来源 23）+
 * 小预算 maxDiffPixels（32 / 144000 像素 ≈ 0.02%，容小面积 AA 抖动，拦真实漂移：
 * 字体回退、断行/布局漂移一像素级即超预算）。本地连续两次实跑零差异（工单验收
 * 记录），预算未经抖动消耗，32 为宽裕但敏感的档位。
 *
 * 分档容差（spec 20261201-1a6b 实现决策 2，工单 20261201-1d45）：图片物化页按素材
 * 分档，数值经校准探针实测——darwin 本地把两档预算临时压 0 连跑两轮三引擎全绿，
 * 同引擎 run-to-run 实际抖动 = 0 像素（threshold 0.2 吸收亚像素 AA 波动），正式预算
 * 为防环境漂移的宽裕保护档，未经抖动消耗：
 * - 严格档 1to1 画布（1:1 blit 硬边无 AA）maxDiffPixels 4（极小档，拦一像素级漂移）；
 * - 放宽档 cover 画布（scale 4.5 分数源窗插值，imageSmoothingQuality 实现相关）
 *   maxDiffPixels 400 ≈ 条带 38016 px 的 1%。
 * 数值本体与分档实现（分区截图：两 canvas 各自元素截图）在
 * tests/image-materialization.pixel.spec.ts；QR 物化页不走截图基线（getImageData
 * 强断言预算零差异，Firefox RFP 开启场景显式红不降级，定向实测记录见其 spec 头注
 * 与工单 Progress）。
 */
const PORT = 5173
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
    testDir: './tests',
    testMatch: '**/*.pixel.spec.ts',
    // workers=1（官方 CI 建议同款）：像素层三测例本就轻，串行压掉引擎间资源争用
    workers: 1,
    timeout: 60_000,
    expect: {
        timeout: 10_000,
        toHaveScreenshot: {
            maxDiffPixels: 32,
            threshold: 0.2,
        },
    },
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
        // 与冒烟层同一 playground 服务器：reuseExistingServer 使两层可各自独立跑，
        // 也可共存复用（CI 由 93df 票统一编排）
        command: `pnpm --filter playground exec vite --port ${PORT} --strictPort`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
    },
    projects: [
        // 引擎约定与冒烟层逐字一致（channel 'chromium' 官方新无头；Firefox 直连
        // prefs 防 macOS 系统代理把 localhost 转出拿 502）
        { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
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
