import { existsSync } from 'node:fs'

import { chromium, firefox, webkit } from '@playwright/test'

/**
 * 引擎二进制在位检查（spec FR-1 场景 1）：某引擎不可用时整轮启动即报错并指明
 * 缺失引擎与安装命令，不静默跳过该引擎（静默跳过 = 三引擎矩阵名存实亡）。
 */
export default function globalSetup(): void {
    const engines = [
        { name: 'Chromium', path: chromium.executablePath() },
        { name: 'Firefox', path: firefox.executablePath() },
        { name: 'WebKit', path: webkit.executablePath() },
    ]
    const missing = engines.filter((engine) => !existsSync(engine.path)).map((engine) => engine.name)
    if (missing.length > 0) {
        const installTargets = engines
            .filter((engine) => !existsSync(engine.path))
            .map((engine) => engine.name.toLowerCase())
            .join(' ')
        throw new Error(
            `浏览器引擎二进制缺失：${missing.join('、')}。请先安装（本机：npx playwright install ${installTargets}；CI：npx playwright install --with-deps）`,
        )
    }
}
