import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

// 发布产物构建（lib mode）。开发期 exports 指向 src 源码直出，
// publishConfig.exports 在 pnpm publish 时切换到本构建产出的 dist。
// JS 按出口名平铺（dist/<name>.js）；dts 镜像 src 目录结构（dist/<域>/index.d.ts）。
export default defineConfig({
    plugins: [
        react(),
        dts({
            tsconfigPath: './tsconfig.json',
            entryRoot: 'src',
            include: ['src/**/*.ts', 'src/**/*.tsx'],
            // 宿主侧 TS bundler 解析会把 dist/index.d.ts 的裸域 barrel 引用
            // （from './canvas'）劫持到同名域 js（canvas.js）——d.ts 符号全丢。
            // vue 包构建已实证的同款坑，显式补 /index.js 后缀消解歧义；
            // 域清单与 lib.entry 五域一一对齐（0433 补齐三面板域，防裸引用歧义）。
            afterBuild: () => {
                const file = resolve(__dirname, 'dist/index.d.ts')
                const domainNames = ['canvas', 'property-panel', 'layer-panel', 'status-bar', 'shared']
                let source = readFileSync(file, 'utf8')
                for (const name of domainNames) {
                    source = source.replaceAll(`from './${name}'`, `from './${name}/index.js'`)
                }
                writeFileSync(file, source)
            },
        }),
    ],
    build: {
        lib: {
            entry: {
                index: 'src/index.ts',
                canvas: 'src/canvas/index.ts',
                'property-panel': 'src/property-panel/index.ts',
                'layer-panel': 'src/layer-panel/index.ts',
                'status-bar': 'src/status-bar/index.ts',
                shared: 'src/shared/index.ts',
            },
            formats: ['es'],
            // 组件样式（各组件副作用 import 的散件）统一抽到 dist/style.css，
            // 出口 ./style.css 随工票 0433 收口挂出（vue 包同款发布形制）
            cssFileName: 'style',
        },
        rollupOptions: {
            // peer 依赖 react 必须 external——内嵌会与宿主形成双 React 实例
            // （hooks 状态跨实例隔离、context 断裂）；jsx 运行时随 react 同轨。
            external: ['react', 'react/jsx-runtime', 'react-dom'],
            output: {
                entryFileNames: '[name].js',
            },
        },
    },
})
