# canvas-web

画布编辑器与前端渲染：graph 契约（与 `php-canvas-next` / `go-canvas` 共享）的 Web 端实现。

文档模型核心包 [`@hankchen/canvas`](https://www.npmjs.com/package/@hankchen/canvas) 住在独立的核心仓 [js-canvas](https://github.com/HankChenCH/js-canvas)（无 DOM 世界）；本仓是 DOM 世界——浏览器渲染后端、编辑器与 Vue 绑定，核心经 npm 依赖接入。

## 包结构

| 包 | npm | 职责 |
| --- | --- | --- |
| `packages/canvas-browser-renderer` | [@hankchen/canvas-browser-renderer](https://www.npmjs.com/package/@hankchen/canvas-browser-renderer) | Canvas2D 五原语后端（矩形/图片 cover/文本基线消化、字体与 QR 物化） |
| `packages/canvas-editor` | [@hankchen/canvas-editor](https://www.npmjs.com/package/@hankchen/canvas-editor) | headless 编辑器内核：store、immer patches 双栈历史、工具状态机、选择/视口/命中/吸附。仅依赖 immer |
| `packages/canvas-editor-vue` | [@hankchen/canvas-editor-vue](https://www.npmjs.com/package/@hankchen/canvas-editor-vue) | Vue 3 薄绑定：响应式桥、composables、画布表面组件、属性面板注册表 |
| `playground` | —（不发布） | 目验页与开发壳 |

依赖方向单向：`editor-vue → editor → { canvas, browser-renderer }`、`browser-renderer → canvas`（核心包来自 npm），
由 tsconfig（结构包无 DOM lib）与 dependency-cruiser 双闸在编译期锁死。

## 安装（宿主视角）

```sh
npm install @hankchen/canvas @hankchen/canvas-browser-renderer @hankchen/canvas-editor @hankchen/canvas-editor-vue
```

## 浏览器兼容

### 最低版本线

承诺下界以 Canvas2D `roundRect` 的引擎版本线为锚（组件 API 面中最晚可用的浏览器特性；数据源 MDN browser-compat-data）：

| 浏览器 | 最低版本 |
| --- | --- |
| Chrome | 99+ |
| Edge | 99+ |
| Firefox | 112+ |
| Safari | 16+ |

### 已验证引擎矩阵

| 引擎 | 验证载体 |
| --- | --- |
| Chromium | Playwright 构建（Edge 由 Chromium 覆盖声明） |
| Firefox | Playwright 构建 |
| WebKit | Playwright 构建；以 WebKit build 作 Safari 近似验证（CI），非品牌版 Safari |

已验证（CI 持续承载）：GitHub Actions（ubuntu-latest）对上表三引擎跑 playground 功能冒烟与渲染像素抽样（每引擎独立基线）；引擎集合 = Playwright 配置的具名 projects（`chromium` / `firefox` / `webkit`），与上表矩阵行一一对应，任一引擎失败即 CI 红灯阻断合并（workflow：`.github/workflows/ci.yml`）。

### 构建目标

与根目录 `.browserslistrc` 同源维护（playground 构建经 browserslist-to-esbuild 接线），漂移由 `pnpm check:browser-baseline` 检查：

```text
last 2 Chrome versions
last 2 Edge versions
last 2 Firefox versions
last 2 Safari versions
Firefox ESR
```

构建目标是随时间滚动的验证与转译范围，与上表固定的最低版本承诺线是两回事：前者决定 playground 构建针对哪些浏览器，后者是组件能力（`roundRect`）的下界承诺，不随构建基线漂移。

## 开发

```sh
export PATH="$(brew --prefix)/opt/node@22/bin:$PATH"   # Node 22 LTS + pnpm 10（keg-only，同 php@8.3 惯例）
pnpm install
pnpm -r typecheck        # 各包类型检查
pnpm -r test             # 各包测试（内核测试在 Node 无 DOM 环境跑）
pnpm -r build            # 发布产物管线（tsup ×2 + vite lib mode）
pnpm depcruise           # 依赖红线校验
pnpm check:guardrails    # 红线自验：故意违规必须被抓
pnpm --filter playground dev   # 目验壳（http://localhost:5173）
```
