# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 2.2.1 - 2026-12-01

- 依赖区间收口（registry 类型缝隙，need 20261201-0a77 / spec 20261201-ecbe 实现决策 2）：`@hankchen/canvas` `^2.1.0` → `^2.2.0`、`@hankchen/canvas-browser-renderer` `workspace:*` → `workspace:^`（发布面 `^3.0.0`）——依赖树锁定 canvas 2.2.0 + renderer 3.x 自洽组合，新装默认态不再落 renderer 2.x 坏组合（`setImage` 装配缝同名异义，消解见 renderer 3.0.0 改名条目）；会话/内核 API 零变化

## 2.2.0 - 2026-10-27

- 版本随 v2.2.0 lockstep（editor-theme-light-dark 特性仅在 `@hankchen/canvas-editor-vue`，本包零改动）


## 2.1.0 - 2026-10-21

- 核心契约跟随（ADR 0026）：`@hankchen/canvas` 升 `^2.1.0`（ImageLayer 增 `clip` 裁剪形状透传），会话/内核 API 零变化——内核零 clip 感知代码，领域值经 updateSpec 直写文档

## 2.0.0 - 2026-10-19

- 核心契约代际对齐（ADR 0024）：`@hankchen/canvas` 升 `^2.0.0`（渲染原语双矩形 blit），会话/内核 API 零变化；版本随 canvas-web v2 代际（browser-renderer 后端签名 major 锁步）

## 0.1.0 - 2026-10-07

首个公开发布。自 canvas-web workspace 内部包（`@hankchen/canvas-next-editor`）更名为 `@hankchen/canvas-editor` 并接入 dist 发布管线（tsup，ESM + dts）；核心契约依赖改为 npm 包 `@hankchen/canvas`。
