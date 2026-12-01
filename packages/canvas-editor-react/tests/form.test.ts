import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 包形制断言（spec 20261201-d840 测试决策 seam 1：构建产物面，黑盒）。
 *
 * 断言 react 包 exports 形制与 vue 包同构（终态，工单 20261201-0433 收口）：
 * - 开发期子路径出口集合：`.`/`./canvas`/`./property-panel`/`./layer-panel`/
 *   `./status-bar`/`./shared` + `./theme.css`（六子路径 + 令牌单源；`./style.css`
 *   与 vue 包同款为发布态专属子路径——dist 聚合产物，开发期出口不列，样式经组件
 *   副作用 import 直达源文件）；跨包出口面漂移由 scripts/check-export-parity.mjs
 *   等价类判定锁定（白名单已清零，0433 起结构差异按等价类机器放行）；
 * - peer 依赖 `react ^19`（React 18 宿主安装期警告即契约，spec FR-6）；
 * - publishConfig 的 dist 切换形制对齐 vue 包（types→dist .d.ts、import/default
 *   →dist .js、css→dist、出口含 ./style.css 与 ./package.json；开发期 exports
 *   不得指 dist；vue 独有的 ./panel-theme.css 为历史兼容 shim，react 无历史包袱
 *   不镜像——等价类口径见 check-export-parity.mjs）。
 *
 * 期望值来源：vue 包 package.json（独立事实源）+ spec FR-6 出口面字面量。
 */
const pkg = JSON.parse(
    readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
) as {
    name: string
    exports: Record<string, unknown>
    publishConfig: {
        access: string
        exports: Record<string, unknown>
    }
    peerDependencies: Record<string, string>
}

const vuePkg = JSON.parse(
    readFileSync(
        fileURLToPath(new URL('../../canvas-editor-vue/package.json', import.meta.url)),
        'utf8',
    ),
) as {
    publishConfig: { exports: Record<string, unknown> }
}

describe('包形制断言（seam 1，黑盒）', () => {
    it('包名与内核依赖：npm 名 @hankchen/canvas-editor-react，内核经 workspace:^ 依赖接入（发布面 caret）', () => {
        expect(pkg.name).toBe('@hankchen/canvas-editor-react')
        expect((pkg as Record<string, unknown>).dependencies).toMatchObject({
            '@hankchen/canvas-editor': 'workspace:^',
        })
    })

    it('开发期 exports 六子路径齐 + theme.css：. 、./canvas 、./property-panel 、./layer-panel 、./status-bar 、./shared 、./theme.css', () => {
        // 65de 落地 canvas 域四出口；af5f 补 ./property-panel；bbc9 补
        // ./layer-panel 与 ./status-bar——spec FR-6 终态六子路径齐；
        // ./style.css 发布态专属（vue 包同款：开发期出口无此键，样式经组件副作用
        // import 直达源文件，发布态由 vite cssFileName 聚合 dist/style.css）
        expect(Object.keys(pkg.exports).sort()).toEqual(
            ['.', './canvas', './property-panel', './layer-panel', './status-bar', './shared', './theme.css'].sort(),
        )
        // 源码直出形制（根 AGENTS.md 双轨 gotcha）：开发期出口指向 src，不指 dist
        expect(pkg.exports['.']).toMatchObject({ default: './src/index.ts' })
        expect(pkg.exports['./canvas']).toMatchObject({ default: './src/canvas/index.ts' })
        expect(pkg.exports['./property-panel']).toMatchObject({ default: './src/property-panel/index.ts' })
        expect(pkg.exports['./layer-panel']).toMatchObject({ default: './src/layer-panel/index.ts' })
        expect(pkg.exports['./status-bar']).toMatchObject({ default: './src/status-bar/index.ts' })
        expect(pkg.exports['./shared']).toMatchObject({ default: './src/shared/index.ts' })
        expect(pkg.exports['./theme.css']).toBe('./src/theme.css')
    })

    it('peer 依赖恰为 react ^19', () => {
        expect(pkg.peerDependencies).toEqual({ react: '^19.0.0' })
    })

    it('publishConfig dist 切换形制对齐 vue 包：六子路径 + theme.css + style.css + ./package.json', () => {
        expect(pkg.publishConfig.access).toBe('public')
        const reactDist = pkg.publishConfig.exports
        const vueDist = vuePkg.publishConfig.exports

        // 出口面终态集合（spec FR-6 字面量）：六子路径 + 两条 css + package.json
        // 透传。vue 多出的 ./panel-theme.css 为历史兼容 shim（@import theme.css），
        // react 无历史出口包袱不镜像——出口覆盖差异由 check-export-parity 等价类
        // 机器放行（css 转发 shim 实读内容验证），不进白名单。
        expect(Object.keys(reactDist).sort()).toEqual(
            [
                '.',
                './canvas',
                './property-panel',
                './layer-panel',
                './status-bar',
                './shared',
                './theme.css',
                './style.css',
                './package.json',
            ].sort(),
        )

        // react 本票出口的 dist 切换：types→dist .d.ts / import+default→dist .js，
        // 与 vue 对应子路径的三键形制逐字段同构（vue 的 ./shared 形制为基准事实）
        expect(reactDist['.']).toEqual(vueDist['.'])
        expect(reactDist['./shared']).toEqual(vueDist['./shared'])
        // canvas 域形制同构（vue 同名子路径为基准，只比形制不比路径外的值）
        expect(reactDist['./canvas']).toEqual(vueDist['./canvas'])
        // bbc9 两域 + af5f 属性面板域 dist 切换形制同构（vue 同名子路径为基准）
        expect(reactDist['./property-panel']).toEqual(vueDist['./property-panel'])
        expect(reactDist['./layer-panel']).toEqual(vueDist['./layer-panel'])
        expect(reactDist['./status-bar']).toEqual(vueDist['./status-bar'])
        // theme.css 落 dist（vue 的 theme.css 同形制：字符串指向 dist）
        expect(reactDist['./theme.css']).toBe('./dist/theme.css')
        expect(reactDist['./theme.css']).toBe(vueDist['./theme.css'])
        // style.css 组件样式副作用出口落 dist（65de finding 1 收口：vue 同款字符串形制）
        expect(reactDist['./style.css']).toBe('./dist/style.css')
        expect(reactDist['./style.css']).toBe(vueDist['./style.css'])
        // ./package.json 透传出口（vue 同款）
        expect(reactDist['./package.json']).toBe('./package.json')

        // publishConfig 出口不得含开发期源码路径（切换即换轨）
        for (const target of Object.values(reactDist)) {
            expect(JSON.stringify(target)).not.toContain('./src/')
        }
    })
})
