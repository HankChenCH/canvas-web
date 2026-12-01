# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 1.0.2 - 2026-12-01

- 依赖区间 caret 形态兑现（registry 类型缝隙，need 20261201-0a77 / spec 20261201-ecbe 实现决策 2，编排 fix-forward 续发）：本版起发布面 `@hankchen/canvas-editor` 为 `^2.2.1` caret（源区间 `workspace:^`）；1.0.1 发布面为精确 `2.2.1`（见下条目备注）——存量装 1.0.1 的宿主升本 patch 即得 caret；本包零代码改动

## 1.0.1 - 2026-12-01

- 依赖区间收口（registry 类型缝隙，need 20261201-0a77 / spec 20261201-ecbe 实现决策 2）：`@hankchen/canvas-editor` 依赖升 `2.2.1`，脱离坏组合 editor@2.2.0 的精确钉挂；本包零代码改动。npm 首发 1.0.1（1.0.0 未发布 npm，包内容随本版一并上线）
- 发布形态备注：本版发布面 editor 为精确 `2.2.1`（源区间 `workspace:*` 的打包语义）；决策 2 的 caret 形态（源区间 `workspace:^` → 发布面 `^2.2.1`）已入源，随后续 patch 版本兑现

## 1.0.0 - 2026-12-01

首个公开发布（spec 20261201-d840 round 1：与 canvas-editor-vue 全面对等的 React 19 薄绑定）。

- 画布表面域（`./canvas`）：CanvasSurface 双层画布表面（点选/拖动/八柄缩放/画拉建层/文本编辑 overlay/右键菜单/查找条内挂）、浮层组（标尺、参考线层、对齐浮条）、gizmo/查找命中/画拉橡皮筋覆盖画笔、rAF 帧调度与 DPR 桥
- 属性面板域（`./property-panel`）：schema 驱动 16 字段控件（表达式/静态双值态、字体清单注入缝、图片上传、简写模式）
- 图层面板域（`./layer-panel`）：图层面板（新建/改名/排序/显隐/锁定/删除）与模板表格表单
- 状态栏域（`./status-bar`）：缩放控件/选中路径/坐标尺寸/物化进行数/资源状态/保存态/schema 声明态/瞬时反馈全壳读数
- shared 域（`./shared`）：useSyncExternalStore 切片桥族（选择/视口/历史/快捷键/文档）、文档交换 hook `useDocumentExchange`（载入→编辑→取出走内核 EditorSession 既有公共面，wire 编解码器宿主注入 @hankchen/canvas decodeGraph/encodeGraph；非法文档原样抛错指认原因，不静默、不渲染半态）、主题状态 `useCnTheme`（日/夜单例 + set/toggle）、下拉底座/帮助面板/Tooltip 等跨域呈现件
- 主题：`./theme.css` 令牌单源（夜间缺省 + html 信号日间整组覆盖，与 vue 包同源，检查脚本锁定两包令牌名集合一致）；`./style.css` 组件样式副作用出口（构建期由 vite lib mode 聚合各组件散件）
- 包形制：六子路径出口 + `./theme.css` + `./style.css`；peerDependencies `react ^19`（React 18 宿主安装期警告即契约）；开发期 exports 指 src 源码直出、`publishConfig.exports` 发布时切 dist（vue 包同款形制）；d.ts 域 barrel 后缀防歧义
- 双护栏（vue/react 双绑定漂移机器检查，见 canvas-web 仓 scripts/）：出口面对等清单检查 + 主题令牌同源检查
