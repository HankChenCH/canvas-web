import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

// 包出口含 .vue SFC（CanvasSurface），barrel 测试需要 vue 插件解析
export default defineConfig({
    plugins: [vue()],
    // 挂载测试需要 SFC scoped 样式注入 jsdom（视口钳制/压缩下限等显示面契约经
    // getComputedStyle 断言）；jsdom 无布局引擎，真实 flex 几何仍归 e2e 宿主页冒烟
    test: { css: true },
})
