# Changelog

本仓全部显著变更记录于此（按包分节，自 v2.2.2 起记录；此前发布见 git tag 与 npm）。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [v2.2.3] - 2026-12-20

### @hankchen/canvas-editor

- 发布通道修正版：v2.2.2 经 npm publish 直发导致 `@hankchen/canvas-browser-renderer` 依赖以 pnpm `workspace:^` 协议原样泄漏（npm 不改写 workspace 协议，pnpm 工作区发布正通道为 pnpm publish），消费者安装失败——v2.2.2 已 npm deprecate 弃用，本版经 pnpm publish 改写为 `^3.0.0` 后发布。内容面与 v2.2.2 完全一致（建议表七函数 + 数字桶显式钉定，见下节）。

### @hankchen/canvas-editor-vue

- 内联 stale 候选副本修复（验收报告 20261220-7bf6 首轮 rejected 硬伤）：2.2.0 dist 构建将当时旧版 canvas-editor 的候选枚举模块整包内联进自身 chunk（非 external 引用），升级 canvas-editor 2.2.3 后补全浮层仍消费包内 stale 内联副本，编辑器补全候选仅四旧函数、七函数全部缺席——本版 workspace 内重建使内联副本吃到 canvas-editor 2.2.3 源，补全候选恢复 11 函数（七新函数 + 四旧函数）。已发布 2.2.1/2.2.2 dist 未重建，同一 stale chunk 原样延续（发布时随存量版本一并 deprecate 指路本版）。内容零逻辑变更，源码零改动。

## [v2.2.2] - 2026-12-20

### @hankchen/canvas-editor

- 表达式内建函数建议表七函数入列（spec 20261220-c9a6 round 1；求值端 = go-canvas v1.10.0）：`EXPRESSION_FUNCTIONS` +7 行——`join`（对象数组取某列拼接，3 参）/`count`（数组计数，空数组 0、缺失空串）/`upper`/`lower`/`trim`/`substr`（2-3 参）/`replace`（字面量全替换），签名与说明以 canvas-semantics 提案 004/005 文档签名面为源；函数名补全候选随表机械生效（消费面 `expressionCandidates.ts` 零改动）
- 数字桶显式钉定数字族：`NUMBER_FUNCTION_SUGGESTIONS` 由「排除 date」改为显式钉定 `number`/`fixed`/`percent`——已知名单扩充不自动进桶（新族不特供字段形状分桶），date/number 分桶行为与既有分桶测试零变化
- 版本决策：实发 2.2.2（npm 上 2.2.1 已被 2026-12-01 发布的旧内容占用，tarball 无 expressionFunctions，npm 版本不可变）；canvas-editor-vue / canvas-editor-react / playground 对本包均为 workspace 协议引用，bump 零失配
