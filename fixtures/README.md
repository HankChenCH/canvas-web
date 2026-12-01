# fixtures：registry 跨包类型护栏夹具（spec 20261201-ecbe / need 20261201-0a77）

两腿夹具的家（spec 实现决策 4/5，消费票 20261201-7903）：

- **腿 2 · 全装配**：[`full-assembly/`](./full-assembly/)——Canvas2DBackend +
  Materializer + 字体注册 + 导出 API + `EditorSession.attachContentBackend`
  装配链（本票 20261201-37c2 落地）。
- **腿 1 · README 最小用法**：[`readme-minimal/`](./readme-minimal/)——三份 README
  最小用法块原样抽为夹具（`scripts/readme-fixture-sync.mjs` 从 README 定界符抽块
  写文件；`check:fixture-sync` 锁 README 块 ↔ 夹具同步，票 20261201-7903 落地）。

夹具只过 `tsc --noEmit`（类型护栏），**不执行渲染**（spec 非目标：不做夹具运行时执行）。

## 跑法（workspace 模式）

```bash
pnpm install
pnpm --filter fixtures-full-assembly typecheck
```

`pnpm -r typecheck` 同样覆盖（夹具包自带 `typecheck` script，进 workspace
`fixtures/*` glob）。类型解析 = workspace 源码直出（各包 exports `types` 指向
`src/index.ts`），对改名/装配缝的变化即时可见。

## 后续票消费（20261201-7903，两模式共用两腿）

- **workspace pack 模式（PR 门）**：workspace 各包 `pnpm pack` → 临时目录干净
  安装（夹具依赖换 tarball 形制）→ 同一 tsc 命令。
- **registry latest 模式（定时巡检）**：干净目录安装 npm latest 包组 → 同一
  tsc 命令。
- 负向验证先例（ADR 0004）：注入旧名 `setImage` 的夹具变体必红，证明护栏真拦；
  变体为临时文件（系统临时目录或 fixtures 外），不落本仓。
