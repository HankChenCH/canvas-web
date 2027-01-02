# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 3.1.0 - 2027-01-02

- QR 可扫密度评估纯函数公共导出（spec `20261231-566c` / 票 `20261231-905e`）：新增 `src/qrDensity.ts` 并由根出口导出 `assessQrScanDensity`、`QR_SCAN_MIN_PX_PER_MODULE`（缺省 2px/模块）及 `QrScanDensity` 类型，依据 `qrModuleMatrix` 模块数与 `zoom` 输出每模块屏幕像素、可扫性及屏幕/文档双域建议最小盒宽
- 极小图层失败标识保底绘制（spec `20261231-566c` / 票 `20261231-905e`）：`markers.ts` 对极小盒失败标识按屏幕域最小 6px 保底折算绘制，保证低缩放下失败状态可辨识
- 许可协议变更（`a7a304f` + 票 `20270101-f2e4` 包内同步）：许可协议由 MIT 切换至 MITNC-1.1（`package.json` `license` 字段为 `"SEE LICENSE IN LICENSE"`，包内 `LICENSE` 同步至 MITNC-1.1 全文）

## 3.0.0 - 2026-12-01

- **Breaking**：`Canvas2DBackend.setImage(src, image)` 改名 `putImage`，签名不变、同参同行为——`setImage` 名归核心包 `@hankchen/canvas` 的字节登记缝（`setImage(key, data: Uint8Array)`），消解两包装配缝同名异义（registry 类型缝隙，need 20261201-0a77）：宿主照任一 README 最小用法装 latest 组合不再 TS2345
- 改名录（存量宿主迁移 = 按映射机械替换方法名）：
  - `backend.setImage(src, image)` → `backend.putImage(src, image)`（本包唯一改名的公开成员；五原语、字体注册 `setFontFamily`、导出契约不动）
- 包内随名同步：Materializer 对后端的图像登记回写（QR 物化与远程图片物化两路）改调 `putImage`（包内调用链，宿主无感）

## 2.2.0 - 2026-10-27

- 版本随 v2.2.0 lockstep（editor-theme-light-dark 特性仅在 `@hankchen/canvas-editor-vue`，本包零改动）


## 2.1.0 - 2026-10-21

- 形状能力后端（ADR 0026，可选能力口加法扩展）：新增 `drawEllipse(x, y, width, height, fillColor, stroke)` 椭圆绘制原语——内切椭圆填充与描边一体（`ctx.ellipse` 路径），fill/stroke 一体表达圆形框的背景与圆周环
- 新增 `drawImageMasked(src, srcRect, dstRect, maskRect)` 掩码 blit 原语——双矩形 blit 语义与 `drawImage` 一致（同一收口实现，含整图哨兵；差异仅在掩码裁剪），后以 `maskRect` 内切椭圆裁剪合成（save/clip/restore），掩码外透明
- 两成员齐备即形状能力后端，核心渲染臂（`@hankchen/canvas` ≥2.1）自动探测承接 `spec.clip: "circle"` 圆形档三步分派（椭圆背景 → 遮罩 blit → 圆周描边）；像素取样矩阵与 PHP/Go 同构（四角露下层、圆心为图、环带描边色、非方盒恒正圆、circle × fit 正交、未知值降级矩形）——采样点距圆缘留过渡带余量，缘上抗锯齿像素不保证跨端一致（不在契约内）
- 导出路径自然承载圆形：`forkWith` 复制物化注册与形状能力，`exportPreviewPng` 接线零改动
- 依赖升 `@hankchen/canvas` `^2.1.0`

## 2.0.0 - 2026-10-19

- **Breaking**：`drawImage` 退役五参 cover 签名，改为双矩形 blit 直映射 `drawImage(src, srcRect, dstRect)`（ADR 0024，镜像 js-canvas 核心 v2 渲染契约）——原语零 fit 语义、零内在尺寸读取，四档 fit（cover/contain/fill/tile）几何全在核心渲染臂算定；`srcRect` 零宽高哨兵 = 整图（按注册图片实际尺寸取整，PHP/Go 同门），`dstRect` 宽或高 ≤0 跳过
- **Breaking**：`coverCrop`/`CropWindow` 公共导出退役（fit 几何上移核心 `coverSourceRect`/`tileRects` 纯函数），本包零 fit 几何
- `imageIntrinsicSize` 能力口保留，由「仅 contain 查询」扩为全 fit 前置度量；适配模式 fill/tile 随核心 v2 转正
- 依赖升 `@hankchen/canvas` `^2.0.0`

## 0.1.0 - 2026-10-07

首个公开发布。自 canvas-web workspace 内部包（`@hankchen/canvas-next-browser-renderer`）更名为 `@hankchen/canvas-browser-renderer` 并接入 dist 发布管线（tsup，ESM + dts）；核心契约依赖改为 npm 包 `@hankchen/canvas`。
