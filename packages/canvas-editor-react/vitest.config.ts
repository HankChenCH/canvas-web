import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// React 组件/hook 测试：jsx 转换走 react 插件；DOM 环境按文件注解
// `// @vitest-environment jsdom`（vue 包同款约定——纯函数测试保持 node 环境）
export default defineConfig({
    plugins: [react()],
})
