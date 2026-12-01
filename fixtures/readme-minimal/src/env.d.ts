/**
 * 夹具宿主环境声明：README 块原样抽取（scripts/readme-fixture-sync.mjs，不手工改），
 * 块的环境前提在此补齐——本文件是夹具脚手架，不参与同步比对。
 *
 * - `*.css`：README 块含包样式副作用引入（theme.css/style.css），宿主经构建器消费，
 *   类型面按通配模块声明（playground vite-env.d.ts 的 vite/client 同款口径，夹具免 vite 依赖；
 *   workspace 模式 react 包开发期 exports 缺 ./style.css 出口，通配声明兜住解析回落）。
 * - `*.vue`：vue 包 barrel `export { default as X } from './X.vue'` 的组件形态声明，
 *   plain tsc 可解（类型面不深入 SFC 内部，护栏咬合面是跨包 JS/TS 类型缝）。
 * - `initialDocText`：react 用法块二以宿主已备常量为前提（载入按钮的样例 wire 文本），块内无声明。
 */
declare module '*.css';
declare module '*.vue';
declare const initialDocText: string;
