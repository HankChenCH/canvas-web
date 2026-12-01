import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 包形制断言（spec 20261201-d840 测试决策 seam 1：构建产物面，黑盒）。
 *
 * 断言 react 包 exports 形制与 vue 包同构：
 * - 开发期子路径出口集合（本票交付面：`.`/`./canvas`/`./shared`/`./theme.css`；
 *   `./property-panel`/`./layer-panel`/`./status-bar`/`./style.css` 列入对等
 *   清单白名单，后续票逐档摘除——见 scripts 出口面对等清单检查）；
 * - peer 依赖 `react ^19`（React 18 宿主安装期警告即契约，spec FR-6）；
 * - publishConfig 的 dist 切换形制对齐 vue 包（types→dist .d.ts、import/default
 *   →dist .js、css→dist、出口含 ./package.json；开发期 exports 不得指 dist）。
 *
 * 期望值来源：vue 包 package.json（独立事实源）+ 工单验收标准字面量。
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
    it('包名与内核依赖：npm 名 @hankchen/canvas-editor-react，内核经 workspace 依赖接入', () => {
        expect(pkg.name).toBe('@hankchen/canvas-editor-react')
        expect((pkg as Record<string, unknown>).dependencies).toMatchObject({
            '@hankchen/canvas-editor': 'workspace:*',
        })
    })

    it('开发期 exports 含已落地域出口：. 、./canvas 、./property-panel 、./shared 、./theme.css', () => {
        // 65de 落地 canvas 域四出口；af5f 落地属性面板域补 ./property-panel
        // （layer-panel/status-bar 归 bbc9 落地时再补，spec FR-6 终态六子路径）
        expect(Object.keys(pkg.exports).sort()).toEqual(
            ['.', './canvas', './property-panel', './shared', './theme.css'].sort(),
        )
        // 源码直出形制（根 AGENTS.md 双轨 gotcha）：开发期出口指向 src，不指 dist
        expect(pkg.exports['.']).toMatchObject({ default: './src/index.ts' })
        expect(pkg.exports['./canvas']).toMatchObject({ default: './src/canvas/index.ts' })
        expect(pkg.exports['./property-panel']).toMatchObject({ default: './src/property-panel/index.ts' })
        expect(pkg.exports['./shared']).toMatchObject({ default: './src/shared/index.ts' })
        expect(pkg.exports['./theme.css']).toBe('./src/theme.css')
    })

    it('peer 依赖恰为 react ^19', () => {
        expect(pkg.peerDependencies).toEqual({ react: '^19.0.0' })
    })

    it('publishConfig dist 切换形制对齐 vue 包：同形制键切换、css 落 dist、含 ./package.json', () => {
        expect(pkg.publishConfig.access).toBe('public')
        const reactDist = pkg.publishConfig.exports
        const vueDist = vuePkg.publishConfig.exports

        // react 本票出口的 dist 切换：types→dist .d.ts / import+default→dist .js，
        // 与 vue 对应子路径的三键形制逐字段同构（vue 的 ./shared 形制为基准事实）
        expect(reactDist['.']).toEqual(vueDist['.'])
        expect(reactDist['./shared']).toEqual(vueDist['./shared'])
        // canvas 域形制同构（vue 同名子路径为基准，只比形制不比路径外的值）
        expect(reactDist['./canvas']).toEqual(vueDist['./canvas'])
        // theme.css 落 dist（vue 的 theme.css 同形制：字符串指向 dist）
        expect(reactDist['./theme.css']).toBe('./dist/theme.css')
        expect(reactDist['./theme.css']).toBe(vueDist['./theme.css'])
        // ./package.json 透传出口（vue 同款）
        expect(reactDist['./package.json']).toBe('./package.json')

        // publishConfig 出口不得含开发期源码路径（切换即换轨）
        for (const target of Object.values(reactDist)) {
            expect(JSON.stringify(target)).not.toContain('./src/')
        }
    })
})
