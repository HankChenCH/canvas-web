# Changelog

本仓全部显著变更记录于此（按包分节，自 v2.2.2 起记录；此前发布见 git tag 与 npm）。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [v2.3.0 / v3.1.0 / v1.1.1] - 2027-01-02

> spec 20270101-aea6 round 1（票 `20270101-f2e4`）：三设计器功能（浮层视口适配 `20261231-b004`、极小图层可用性 `20261231-566c`、表达式文本显示自适应 `20261231-2f46`）四包同轮发版。依赖拓扑发版顺序：`@hankchen/canvas-browser-renderer@3.1.0` → `@hankchen/canvas-editor@2.3.0`（再出口 renderer 新增的 `assessQrScanDensity`）→ `@hankchen/canvas-editor-vue@2.3.0` → `@hankchen/canvas-editor-react@1.1.1`（原拟发 `1.1.0` 触发 npm 服务端隐式审核暂存卡死，经用户显式拍板改发 `1.1.1`）。`@hankchen/canvas`（`js-canvas`）零改动、零 tag、零重发。

### @hankchen/canvas-browser-renderer（3.0.0 → 3.1.0）

- 极小图层失败标识保底绘制（spec `20261231-566c` / 票 `20261231-905e` / `3d26860`）：`markers.ts` 对极小盒失败标识按屏幕域最小 6px 保底折算绘制，保证低缩放下失败状态可辨识
- QR 可扫密度评估纯函数公共导出（spec `20261231-566c` / 票 `20261231-905e` / `c14d116`、`43d837b`）：新增 `src/qrDensity.ts` 并由根出口导出 `assessQrScanDensity` 与阈值常量（`QR_SCAN_MIN_PX_PER_MODULE` 等），依据 `qrModuleMatrix` 模块数与 `zoom` 给出每模块屏幕像素、可扫性及屏幕/文档双域建议最小盒宽
- 范围外随发元数据与包内文件变更（`a7a304f` + 票 `20270101-f2e4`）：`package.json` `license` 字段由 `"MIT"` 变更为 `"SEE LICENSE IN LICENSE"`，包内 `LICENSE` 同步更新为 MITNC-1.1 全文；包内 `CHANGELOG.md` 补齐 `3.1.0` 节

### @hankchen/canvas-editor（2.2.3 → 2.3.0）

- 极小图层柄聚合与单柄等比缩放（spec `20261231-566c` / 票 `20261231-b162` / `17237d4`、`e3b4759`）：屏幕尺寸低于 16px 阈值时柄集折叠为右下单柄（`collapsed` 态），聚合态单柄拖拽固定等比缩放起点
- 极小图层最小命中面（spec `20261231-566c` / 票 `20261231-b162` / `2ab2dfb`、`e75edbe`）：`hitTest` 在任一维屏幕尺寸低于最小命中面下限时按屏幕域扩张命中矩形，重叠候选取盒中心距最近者
- QR 密度评估再出口与依赖升级（spec `20261231-566c` / 票 `20261231-905e` / `c14d116`）：内核根出口再出口 `assessQrScanDensity` 及常量，维持绑定层经内核访问渲染共享逻辑的单向边界；发布面依赖 `@hankchen/canvas-browser-renderer` 由 `workspace:^` 改写为 `^3.1.0`（须先发 renderer 再发 editor）
- 表达式文本显示自适应视图变换（spec `20261231-2f46` / 票 `20261231-933c` / `9009691`、`e3f10ef`）：新增 `src/session/displayFit.ts` 并接入 `previewCanvas` 组装序——表达式标记文本层源文超盒时按 1px 步长缩小显示字号（下限 8px，含不可信数值 `Number.isFinite` 守卫与 256 步上界），仅作用于设计器预览视图，文档 wire 字节与导出终图语义零变化
- 范围外随发许可变更（`a7a304f` + 票 `20270101-f2e4`）：`package.json` `license` 字段由 `"MIT"` 变更为 `"SEE LICENSE IN LICENSE"`，包内 `LICENSE` 同步更新为 MITNC-1.1 全文

### @hankchen/canvas-editor-vue（2.2.3 → 2.3.0）

- 浮层与面板视口适配（spec `20261231-b004` / 票 `20261231-1485`、`20261231-0da5`、`20261231-4093` / `17bfbf9`）：`StatusBar` 长文案段省略截断 + `title` 全文与收缩梯次、`ExpressionCompletionPopup` 候选段名单行省略截断、`Tooltip` 视口宽约束与折行防截尾、编辑工具条框 `bottom` 视口钳制、橡皮筋气泡右/下缘越出画布视口翻入矩形内侧、`FindBar` 窄容器宽钳制与输入框收缩、查找期对齐浮条让位及 `createBand` / `useTextEditing` 适配
- 极小图层 QR 密度提示与聚合柄消费（spec `20261231-566c` / 票 `20261231-b162`、`20261231-905e` / `d052d85`）：`PropertyPanel.vue` 静态 QR 值字段旁展示不可扫风险提示与建议最小盒尺寸（超容量异常降级无提示，不进面板渲染路径），画布挂载面钉死极小盒单柄选中契约
- 表达式文本放大浮层与编辑滚动通道（spec `20261231-2f46` / 票 `20261231-b0e9` / `8b6acdc`）：`./canvas` 新增导出 `ExpressionMagnifier.vue`（悬停优先于选中、源文原样镜像、视口钳位、编辑互斥），画布滚轮让路文本录入元素原生滚动且编辑浮层文本域超内容可滚（出口对等清单等价类 3 补记见票 `20270101-622a` / `b0c1e4c`，脚本不入包）
- ADR 0007 内联副本换新与依赖升级：发布面依赖 `@hankchen/canvas-editor` 由 `workspace:^` 改写为 `^2.3.0`——workspace 全量重建使 `dist/*.js` 中值内联的 `@hankchen/canvas-editor` 与 `@hankchen/canvas-browser-renderer` 模块同步更新（含 `assessQrScanDensity` / `QR_SCAN_MIN_PX_PER_MODULE` 与 11 表达式函数建议表/补全候选），`displayFit`、最小命中面（`hitTest`）、柄聚合（`resizeHandlesAt`）经声明的 `canvas-editor@^2.3.0` 运行时实例生效
- 范围外随发许可变更（`a7a304f` + 票 `20270101-f2e4`）：`package.json` `license` 字段由 `"MIT"` 变更为 `"SEE LICENSE IN LICENSE"`，包内 `LICENSE` 同步更新为 MITNC-1.1 全文

### @hankchen/canvas-editor-react（1.0.2 → 1.1.1）

- 版本决策：`1.1.0` 于 `2027-01-02 13:16:30 UTC` 提交后触发 npm 服务端隐式审核暂存卡死（超 69 分钟仍返回 404、重发报 `409 Conflict - Cannot publish over previously staged version "1.1.0"`，命中 `npm/cli#9889`），经用户显式拍板改发 `1.1.1` 立即解阻（内容面与 `1.1.0` 完全一致）
- 极小图层 QR 密度提示与聚合柄消费（spec `20261231-566c` / 票 `20261231-b162`、`20261231-905e` / `d052d85`）：`PropertyPanel.tsx` 静态 QR 值字段旁镜像密度提示与建议最小盒尺寸（超容量异常降级无提示、`visibleSections` 依赖收窄为 `viewport.zoom`），画布挂载面钉死极小盒单柄选中契约
- 依赖升级与 ADR 0007 内联副本换新：发布面依赖 `@hankchen/canvas-editor` 由 `workspace:^` 改写为 `^2.3.0`——workspace 全量重建使 `dist/*.js` 中值内联模块同步更新（含 `assessQrScanDensity` / `QR_SCAN_MIN_PX_PER_MODULE` 与 11 表达式函数建议表/补全候选），`displayFit`、最小命中面（`hitTest`）、柄聚合（`resizeHandlesAt`）经声明的 `canvas-editor@^2.3.0` 运行时实例生效（注：按 spec `20261231-2f46` 实现决策 5，`ExpressionMagnifier` 单侧归属 vue 包，react 不镜像；`b004` 浮层视口适配仅落于 vue 包）
- 范围外随发变更：`ContextMenu` 改用原生 `addEventListener('pointerdown', stopPropagation)` 修复 React 合成事件委托导致菜单项点击失效（spec `20261201-359b` / 票 `20261201-e11b` / `3881949`、`ef977e8`，合入于 `1.0.2` 发版之后）；许可协议变更为 MITNC-1.1（`a7a304f` 改 `package.json` `license` 为 `"SEE LICENSE IN LICENSE"` + 票 `20270101-f2e4` 同步包内 `LICENSE` 全文）

### 非入包提交核验

- `76d657f`（`AGENTS.md`、`docs/standards/security-review.md`、`docs/standards/security-review-scene.md`）与 `b0c1e4c`（`scripts/check-export-parity.mjs`）均不在四包 `files` 清单内，不随 tarball 发布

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
