# @hankchen/canvas-editor-react

[@hankchen/canvas-editor](https://www.npmjs.com/package/@hankchen/canvas-editor) 的 React 19 薄绑定：hooks 切片桥、画布表面组件（CanvasSurface）、schema 驱动属性面板、图层面板、状态栏与文档交换 hooks。

**最低 React 19**：peerDependencies 为 `react ^19`，React 18 宿主安装时会收到 peer 不满足警告（安装期警告即契约，不做 18 兼容）。画布表面依赖 DOM，无 SSR/RSC 适配声明。

## 安装

```sh
npm install @hankchen/canvas @hankchen/canvas-editor @hankchen/canvas-browser-renderer @hankchen/canvas-editor-react
```

（`@hankchen/canvas` 提供 wire 编解码与领域类型，`@hankchen/canvas-browser-renderer` 提供画布渲染后端——宿主按用法按需直连，见下方最小用法。）

## 样式引入（副作用 import，必须）

组件样式与主题令牌都是**样式副作用出口**，需在应用入口以副作用方式引入两个文件：

```ts
import '@hankchen/canvas-editor-react/theme.css'  // 主题令牌单源（--cn-*，日/夜两套）
import '@hankchen/canvas-editor-react/style.css'  // 组件样式（面板/状态栏/标尺/浮层/画布表面布局几何）
```

- **未引入时**：功能不受影响（交互、编辑、文档交换全部可用），但 chrome 面板/状态栏/标尺/浮层/画布桌面呈**无令牌缺省态**（颜色回落浏览器缺省/继承值），观感非契约——补引入即整组恢复。
- `theme.css` 是颜色令牌唯一来源；`style.css` 只 `var()` 消费令牌，两者职责分离，宿主可只换肤不动组件样式。

## 最小用法一：嵌入全套（画布 + 三面板 + 状态栏）

```tsx
import { useRef } from 'react'
import '@hankchen/canvas-editor-react/theme.css'
import '@hankchen/canvas-editor-react/style.css'
import {
    CanvasSurface,
    LayerPanel,
    PropertyPanel,
    StatusBar,
    HelpDialog,
    useShortcuts,
    createRafScheduler,
} from '@hankchen/canvas-editor-react'
import { EditorSession } from '@hankchen/canvas-editor'
import { Canvas2DBackend, Materializer } from '@hankchen/canvas-browser-renderer'

const editor = new EditorSession({ scheduleFrame: createRafScheduler() })

function App() {
    const materializerRef = useRef<Materializer | null>(null)

    useShortcuts(editor)

    return (
        <div className="my-editor-shell">
            <LayerPanel editor={editor} />
            <CanvasSurface
                editor={editor}
                onReady={(surface) => {
                    const ctx = surface.contentCanvas.getContext('2d')
                    if (ctx === null) return
                    // 宿主装配渲染后端后打开文档（覆盖画笔等完整装配见仓库 playground react 目验页）
                    const backdrop = new Canvas2DBackend(ctx)
                    const materializer = new Materializer(backdrop)
                    editor.attachContentBackend(backdrop)
                    materializerRef.current = materializer
                    editor.openDocument({
                        width: 800,
                        height: 600,
                        background: null,
                        layers: [],
                    })
                    const doc = editor.store.doc
                    if (doc !== null) materializer.materialize(doc)
                }}
            />
            <PropertyPanel editor={editor} />
            <StatusBar editor={editor} />
            <HelpDialog />
        </div>
    )
}
```

选中图层后属性面板逐字段编辑写回文档、图层面板新建/排序/显隐/删除、状态栏读数实时联动——与 Vue 版逐项同语义。

## 最小用法二：文档载入 → 编辑 → 取出

文档交换走内核 EditorSession 既有公共面，wire 编解码器用 `@hankchen/canvas` 的 `decodeGraph`/`encodeGraph`（与 Vue 宿主同一对函数、同一 graph 协议）：

```tsx
import { decodeGraph, encodeGraph } from '@hankchen/canvas'
import { useDocumentExchange } from '@hankchen/canvas-editor-react'

function DocActions({ editor }: { editor: EditorSession }) {
    const exchange = useDocumentExchange(editor, { decode: decodeGraph, encode: encodeGraph })

    const load = (wireText: string) => {
        // 非法文档原样抛错（JSON 语法错误 / 未知图层类型 / 模板双键冲突……消息指认原因），
        // 抛错时会话状态零触碰，不渲染半态
        exchange.loadDocument(JSON.parse(wireText))
    }

    const save = () => {
        const wire = exchange.extractDocument() // 当前文档 canonical wire graph；无文档为 null
        if (wire !== null) console.log(JSON.stringify(wire))
    }

    return (
        <>
            <button onClick={() => load(initialDocText)}>载入</button>
            <button onClick={save}>取出</button>
        </>
    )
}
```

`exchange.doc` 是文档响应式快照（编辑事务/撤销重做/载入后同步）。也可直接调内核门面：`editor.openDocument(canvas)` / `editor.store.doc`——hook 只是把同一公共面以 hooks 形态暴露完整。

## 子路径出口

`.`、`./canvas`、`./property-panel`、`./layer-panel`、`./status-bar`、`./shared`、`./theme.css`（主题令牌单源）、`./style.css`（组件样式副作用出口）。

```ts
import { CanvasSurface } from '@hankchen/canvas-editor-react/canvas'
import { useDocumentExchange } from '@hankchen/canvas-editor-react/shared'
```

## 主题（日间/夜间）

编辑器外观（面板/状态栏/标尺/浮层/画笔/画布桌面等 chrome，术语见仓库 `GLOSSARY.md`）支持日间/夜间两套主题；**文档纸面不参与主题**。颜色令牌单源在 `theme.css`：夜间为缺省（零配置即夜间），日间由 html 上的信号整组驱动。

### 接入（三步）

1. 应用入口引入 `theme.css`（与 `style.css` 并列，见上文样式引入）。
2. 不做任何事即夜间。要切日间，往 **html 元素**设信号：`<html data-cn-theme="light">`。**信号只设一处**（推荐 html；CSS 无法按 DOM 距离裁决同名冲突，多处设置属未定义行为）。
3. 裸信号即生效，无需任何包 API：手动往 html 加 `data-cn-theme="light"`、`data-theme="light"` 或 `class="light"` 任一，观感即切日间。

### 包内主题状态：`useCnTheme()`

不用外部状态库的宿主可用包内轻量 hook（`./shared` 与根出口导出）：

```ts
const { theme, set, toggle } = useCnTheme({ storageKey?: string, target?: () => HTMLElement | null })
```

模块级单例（`'light' | 'dark'`，多处调用共享同一状态，`useSyncExternalStore` 接线）；写出即同步 `data-cn-theme` 到目标元素（缺省 `document.documentElement`，夜间也显式写保持信号可见）；`storageKey` 传入才持久化；document/localStorage 访问延迟到函数体内（SSR/测试安全）。不监听 `prefers-color-scheme`、无切换动画。

### 已知限制

- 信号只认 html 一处；多处设置同名信号属未定义行为。
- 手动信号（不经 `useCnTheme`）时包内读数不跟随——`useCnTheme` 的 `theme` 是包内单例读数，宿主自管信号时以信号为准。

### 换肤逃生口

宿主仍可在主题消费根类（`.cn-props`、`.cn-statusbar` 等，见 theme.css 枚举）上覆盖 `--cn-*` 单令牌换肤：优先级为主题整组值之上、宿主覆盖之下。随主题变色的令牌只在 theme.css 定义，组件样式只 `var()` 消费。

## 完整目验

完整装配示例（画布浮层组、标尺/参考线、右键菜单、查找替换、文档交换操作入口）见 [canvas-web playground](https://github.com/HankChenCH/canvas-web) 的 react 目验页。
