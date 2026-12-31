/**
 * react 目验页（spec 20261201-d840 FR-7/FR-2/FR-9，工单 20261201-65de/af5f/0433）。
 *
 * 承载 canvas-editor-react 的人工对等目验：demo 文档与 vue 目验页同源（同一
 * ./demoGraph 模块），画布点选/拖动/缩放/undo/redo/快捷键可用，属性面板（工票
 * af5f：schema 驱动 16 字段）选中图层即可逐字段编辑并写回文档，日/夜主题切换
 * 走 react 包 theme.css（令牌与 vue 包同源，检查脚本锁定）。会话装配走内核既有
 * 注入缝——帧调度器（react 包 createRafScheduler）、字体清单（fontCatalog，经
 * FONT_PICKER_KEY 注入面板字体控件）、数据源声明（setDataSourceSchema，面板
 * 补全/点选器门态）、覆盖画笔（setOverlayPainter：资源标识 + 查找命中 + gizmo +
 * 画拉橡皮筋）——与 vue 页同语义，内核与 renderer 零改动。画布浮层组（工票
 * fee5）：查找/右键/文本编辑 overlay 内挂 CanvasSurface（零宿主接线）；标尺/
 * 参考线层/对齐浮条是宿主级覆盖物——canvas-area 定位上下文内挂载，从标尺拖出
 * 参考线的四回调转发到参考线层 handle（载荷直传）；⇧R 开关随内核注册表自带。
 * 文档交换（工票 0433，FR-9）：头栏「载入 demo 文档 / 取出 graph JSON」操作入口
 * 走 useDocumentExchange（内核 EditorSession 既有公共面，编解码器注入 vue 宿主
 * 同一对 @hankchen/canvas 函数）；非法文档显式报错进状态栏反馈段（不静默、不
 * 渲染半态）；状态栏资源段/保存段随宿主动作接线（物化订阅 + clean 基线比较）。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

// 主题令牌单源（react 包镜像；样式副作用引入 = 包出口 theme.css）+ 宿主
// tailwind 工具类（面板控件 anatomy 配方经 @source 扫描编译——vue 页 main.ts
// 同源装载，令牌在前工具类在后）
import '@hankchen/canvas-editor-react/theme.css'
import './style.css'

import {
    AlignFloatBar,
    CanvasSurface,
    FONT_PICKER_KEY,
    GuidesOverlay,
    HelpDialog,
    LayerPanel,
    PropertyPanel,
    Ruler,
    StatusBar,
    createRafScheduler,
    drawCreateRubberBand,
    drawFindMatches,
    drawSelectionGizmo,
    useCnTheme,
    useDocumentExchange,
    useHistory,
    useShortcuts,
    type CanvasSurfaceReady,
    type DocumentCodec,
    type FontPickerContext,
    type GuidesOverlayHandle,
    type RulerGuideGesture,
} from '@hankchen/canvas-editor-react'
import { Materializer, applyViewportTransform, canvasFontCssFamily, drawResourceMarkers, type ResourceState } from '@hankchen/canvas-browser-renderer'
import { createMeasureTextMeasurerFactory, decodeGraph, encodeGraph } from '@hankchen/canvas'
import { EditorSession, memoizeTextPolicies, type FontCatalogEntry, type OverlayPainter, type UploadFile } from '@hankchen/canvas-editor'

import { GridBackdropBackend } from './gridBackdrop'
import { DEMO_GRAPH_JSON } from './demoGraph'
// 查找期对齐浮条让位：宿主壳按内核查找会话态位移（与查找条同位叠放会让两端
// 钮不可点），装配与 vue 目验页共用
import { bindAlignFloatFindYield } from './alignFloatFindYield'
import { SAMPLE_DATASET_SCHEMA } from './sampleDatasetSchema'

// ---- 会话装配（宿主职责）：与 vue 目验页同一组注入缝 ----

/** data URL 兜底上传：本机字节 → 内联引用（物化管线可装载，可离线演示） */
async function uploadToDataUrl(file: UploadFile): Promise<string> {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < file.bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...file.bytes.subarray(i, i + chunkSize))
    }
    const base64 = btoa(binary)
    const mime = file.mime || 'application/octet-stream'
    return `data:${mime};base64,${base64}`
}

// 文档交换编解码器（vue 宿主同一对：@hankchen/canvas decodeGraph/encodeGraph），
// 模块级常量保证引用稳定（hook 内另有 latest-ref 兜底）
const graphCodec: DocumentCodec = { decode: decodeGraph, encode: encodeGraph }

/** 资源状态文案（vue 页 assetsStatus 同文案口径，喂状态栏资源段） */
function assetsStatus(pendingCount: number, failedCount: number): string {
    if (pendingCount > 0) return `资源物化中（在途 ${pendingCount}）…`
    if (failedCount > 0) return `部分资源物化失败（占位 + 红叉标识）：${failedCount} 项`
    return '资源就绪，已渲染'
}

/** 未保存标记防抖窗口（vue 页 DIRTY_DEBOUNCE_MS 同值）：编辑事务后延迟比较，文本连打不逐键编码 */
const DIRTY_DEBOUNCE_MS = 500

function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(url)
}

// measureText 度量注入（与 vue 页同口径）：真实字体度量经 session 既有
// textPolicies 缝显式注入——画布盒与面板解析值同源走真实度量
const measureCtx = document.createElement('canvas').getContext('2d')
const editor = new EditorSession({
    scheduleFrame: createRafScheduler(),
    fitMargin: 48,
    uploadHandler: uploadToDataUrl,
    fontCatalog: [{ label: 'Open Sans（演示字体）', ref: '/fonts/open-sans.ttf' }],
    textPolicies: measureCtx
        ? memoizeTextPolicies({
              measurerFactory: createMeasureTextMeasurerFactory(measureCtx, { fontCssFamily: canvasFontCssFamily }),
          })
        : undefined,
})

// 数据源声明注入（与 vue 页 applyDataSourceSchema 同语义）：面板补全/点选器
// 的门态唯一来源（声明随会话，doc 通知不重置）
editor.setDataSourceSchema(SAMPLE_DATASET_SCHEMA)

/** 网格底纹线色随主题（vue 页 gridColor 同值：暗桌淡青 / 亮桌淡墨） */
function gridColor(current: 'dark' | 'light'): string {
    return current === 'dark' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(15, 23, 42, 0.08)'
}

interface Assembly {
    backdrop: GridBackdropBackend
    materializer: Materializer
    unsubscribes: (() => void)[]
}

function ReactPage(): ReactNode {
    // theme 读数经 useSyncExternalStore 响应式（set 后本组件重渲染）；信号同时
    // 落 html（useCnTheme 内部），theme.css 的日间覆盖随之生效
    const { theme, set } = useCnTheme()
    const { canUndo, canRedo } = useHistory(editor)
    const [docNote, setDocNote] = useState('demo：证书模板（与 vue 目验页同源 demoGraph）')
    const [pendingCount, setPendingCount] = useState(0)
    const [resourceNote, setResourceNote] = useState('资源物化中…')
    const [saveState, setSaveState] = useState<'dirty' | 'clean'>('clean')
    const assemblyRef = useRef<Assembly | null>(null)
    useShortcuts(editor)

    // 文档交换（工票 0433，FR-9）：载入 → 编辑 → 取出走 hook（内核 EditorSession
    // 既有公共面 + 宿主注入 wire 编解码器，与 vue 宿主同 API 语义）
    const exchange = useDocumentExchange(editor, graphCodec)

    // 未保存标记（状态栏保存段接线）：clean 基线 = canonical encode 快照（载入/
    // 取出后复位），doc 通知防抖比较（vue 页 syncDirty 同语义）
    const savedSnapshotRef = useRef<string | null>(null)
    const dirtyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const markCleanBaseline = (): void => {
        const doc = editor.store.doc
        savedSnapshotRef.current = doc === null ? null : JSON.stringify(encodeGraph(doc))
        setSaveState('clean')
    }
    useEffect(() => {
        const computeDirty = (): void => {
            const doc = editor.store.doc
            const current = doc === null ? null : JSON.stringify(encodeGraph(doc))
            setSaveState(current !== null && current !== savedSnapshotRef.current ? 'dirty' : 'clean')
        }
        const unsubscribe = editor.subscribe((change) => {
            if (change.scope !== 'doc') return
            if (dirtyTimerRef.current !== null) clearTimeout(dirtyTimerRef.current)
            dirtyTimerRef.current = setTimeout(() => {
                dirtyTimerRef.current = null
                computeDirty()
            }, DIRTY_DEBOUNCE_MS)
        })
        return () => {
            if (dirtyTimerRef.current !== null) clearTimeout(dirtyTimerRef.current)
            unsubscribe()
        }
    }, [editor])

    // 载入入口（工票 0433）：一键重载 demo 文档；非法文档显式报错并指认原因
    // （hook 透传 decode 既有校验错误），文档状态零触碰（不渲染半态）
    const loadDemo = (): void => {
        try {
            exchange.loadDocument(JSON.parse(DEMO_GRAPH_JSON))
            markCleanBaseline()
            editor.fitToSurface()
            setDocNote('demo 已载入：点选/拖动/缩放/双击编辑/⌘F 查找/右键菜单/标尺参考线/对齐浮条全项可用')
        } catch (error) {
            setDocNote(`载入失败：${error instanceof Error ? error.message : String(error)}`)
        }
    }

    // 取出入口（工票 0433）：当前文档 canonical encode → graph JSON 下载（vue 页
    // saveGraph 同语义：取出即 clean 基线，再次载入无损复原）
    const extractGraph = (): void => {
        const wire = exchange.extractDocument()
        if (wire === null) {
            setDocNote('取出失败：会话无文档')
            return
        }
        downloadBlob(new Blob([JSON.stringify(wire, null, 2)], { type: 'application/json' }), 'react-demo.graph.json')
        markCleanBaseline()
        setDocNote('已取出 graph JSON（react-demo.graph.json）· 再次载入无损复原')
    }

    // 参考线层 handle（工票 fee5）：承接 Ruler 拖出参考线四回调的转发目标
    // （载荷直传；内联箭头保证每次触发都取当前 ref）
    const guidesHandleRef = useRef<GuidesOverlayHandle | null>(null)

    // 查找期对齐浮条让位：.canvas-area 是对齐浮条壳与查找条（CanvasSurface 内
    // 挂）的共同定位上下文，装配按内核会话态在壳上写/清内联 top（关闭回落壳
    // 样式 top 14 原位）；effect 返回卸装函数即订阅生命周期归宿
    const canvasAreaRef = useRef<HTMLDivElement | null>(null)
    const alignFloatShellRef = useRef<HTMLDivElement | null>(null)
    useEffect(
        () =>
            bindAlignFloatFindYield({
                editor,
                container: () => canvasAreaRef.current,
                shell: () => alignFloatShellRef.current,
            }),
        [],
    )
    const forwardGuideGesture = (fire: 'begin' | 'move' | 'end', gesture: RulerGuideGesture): void => {
        const handle = guidesHandleRef.current
        if (handle === null) return
        if (fire === 'begin') handle.beginGuideDrag(gesture)
        else if (fire === 'move') handle.moveGuideDrag(gesture)
        else handle.endGuideDrag(gesture)
    }

    // 字体清单切片（vue 页 provide FONT_PICKER_KEY 同语义）：entries 随 catalog
    // 订阅联动（上传追加实时联动），上传动作接内核 uploadFont。订阅走 useState
    // 而非 useSyncExternalStore——内核 FontCatalog.entries 是每次访问展开新数组
    // 的 getter（无稳定快照），外部 store 同步原语会以快照抖动陷入重渲染循环；
    // 通知回调直带新清单（内核 notify 语义），setState 接线即快照（宿主页代码，
    // 绑定包的 store 切片仍走 useSyncExternalStore 稳定引用面）
    const [fontEntries, setFontEntries] = useState<readonly FontCatalogEntry[]>(() => editor.fontCatalog.entries)
    useEffect(() => editor.fontCatalog.subscribe(setFontEntries), [])

    const fontPickerValue = useMemo<FontPickerContext>(
        () => ({ entries: fontEntries, canUpload: editor.canUpload, uploadFont: (file) => editor.uploadFont(file) }),
        [fontEntries],
    )

    // CanvasSurface 装配完成：构建渲染后端 + 覆盖画笔 + 打开 demo 文档（vue 页
    // onReady 同语义移植）
    const handleReady = (surface: CanvasSurfaceReady): void => {
        const contentCtx = surface.contentCanvas.getContext('2d')
        const overlayCtx = surface.overlayCanvas.getContext('2d')
        if (!contentCtx || !overlayCtx) return

        const backdrop = new GridBackdropBackend(contentCtx)
        backdrop.color = gridColor(theme)
        const materializer = new Materializer(backdrop)
        editor.attachContentBackend(backdrop)

        // 覆盖画笔（宿主组合，gizmo 同缝）：清屏 → 施加与内容层同一呈现变换 →
        // 资源物化标识 → 查找命中 → gizmo → 画拉橡皮筋（画笔序同 vue 页：当前
        // 命中与选区框重叠时选区框压上）
        const overlayPainter: OverlayPainter = (args) => {
            if (!args.doc) return // 无文档只清屏（vue 页同款守卫；资源标识/gizmo 依赖文档）
            overlayCtx.setTransform(1, 0, 0, 1, 0, 0)
            overlayCtx.clearRect(0, 0, overlayCtx.canvas.width, overlayCtx.canvas.height)
            applyViewportTransform(overlayCtx, {
                dpr: args.dpr,
                zoom: args.viewport.zoom,
                x: args.viewport.x,
                y: args.viewport.y,
            })
            drawResourceMarkers(overlayCtx, args.doc, materializer.state, args.viewport.zoom)
            drawFindMatches(overlayCtx, editor, args)
            drawSelectionGizmo(overlayCtx, editor, args)
            drawCreateRubberBand(overlayCtx, editor, args)
        }
        editor.setOverlayPainter(overlayPainter)

        const unsubscribes = [
            // 物化就绪即补绘（资源图片异步装载）+ 在途计数/资源文案喂状态栏两段
            materializer.subscribe(() => {
                setPendingCount(materializer.pendingCount)
                const failed = Object.values(materializer.state as ResourceState).filter(
                    (entry) => entry.status === 'failed',
                ).length
                setResourceNote(assetsStatus(materializer.pendingCount, failed))
                editor.invalidate('both')
            }),
            // 文档变更 = 驱动物化补调度
            editor.subscribe((change) => {
                if (change.scope !== 'doc') return
                const doc = editor.store.doc
                if (doc) materializer.materialize(doc)
            }),
        ]
        assemblyRef.current = { backdrop, materializer, unsubscribes }

        // 初始载入走文档交换 hook（与载入按钮同一条路径）；非法数据显式报错
        let doc
        try {
            doc = exchange.loadDocument(JSON.parse(DEMO_GRAPH_JSON))
        } catch (error) {
            setDocNote(`载入失败：${error instanceof Error ? error.message : String(error)}`)
            return
        }
        markCleanBaseline()
        materializer.materialize(doc)
        // 初始进入：整页 fit-min 语义。fit 延到布局稳态——装配 effect 在 webkit 上
        // 先于最终 flex 布局执行（装配时画布读数 1264×320、稳态 760×706 实录），
        // 同步 fit 把视口钉在错误缩放（4% 实录）且 ResizeObserver 只补尺寸不再
        // fit。双 rAF = 布局与首轮回调（ResizeObserver 喂 setSurfaceSize）都落定
        // 后的下一帧，fit 读数即最终画布尺寸。载入/取出按钮路径布局已稳，直接 fit。
        requestAnimationFrame(() => {
            requestAnimationFrame(() => editor.fitToSurface())
        })
        setDocNote('demo 已载入：点选/拖动/缩放/双击编辑/⌘F 查找/右键菜单/标尺参考线/对齐浮条全项可用')
    }

    // 卸载收尾（页面级卸载罕见，但订阅必须随组件生命周期有归宿）
    useEffect(
        () => () => {
            assemblyRef.current?.unsubscribes.forEach((fn) => fn())
            assemblyRef.current = null
            editor.dispose()
        },
        [],
    )

    const toggleTheme = (): void => {
        const next = theme === 'dark' ? 'light' : 'dark'
        set(next)
        const backdrop = assemblyRef.current?.backdrop
        if (backdrop) {
            backdrop.color = gridColor(next)
            editor.invalidate('content') // 网格线色随主题重绘（gizmo 不动）
        }
    }

    return (
        // cn-props = 编辑器 chrome 令牌命名空间（theme.css 根类清单内）：页壳
        // 全部用色消费主题令牌，日/夜整组切换可见（纸面色不在此命名空间内随
        // 文档内容走）
        <div className="cn-props react-shell">
            <header className="react-bar">
                <strong>canvas-editor-react 目验页</strong>
                <span className="note" data-react-doc-note>
                    {docNote}
                </span>
                <span className="spacer"></span>
                {/* 文档交换操作入口（工票 0433）：载入 demo / 取出 graph JSON，
                    走 useDocumentExchange（内核 EditorSession 既有公共面） */}
                <button type="button" data-react-load-demo onClick={loadDemo}>
                    载入 demo 文档
                </button>
                <button type="button" data-react-extract onClick={extractGraph}>
                    取出 graph JSON
                </button>
                <button
                    type="button"
                    data-react-undo
                    data-undo
                    disabled={!canUndo}
                    onClick={() => editor.undo()}
                >
                    撤销 ⌘Z
                </button>
                <button
                    type="button"
                    data-react-redo
                    data-redo
                    disabled={!canRedo}
                    onClick={() => editor.redo()}
                >
                    重做 ⇧⌘Z
                </button>
                <button type="button" data-theme-toggle onClick={toggleTheme}>
                    切换日/夜主题（当前：{theme === 'dark' ? '夜间' : '日间'}）
                </button>
            </header>
            <main className="react-stage">
                {/* 图层面板（工票 bbc9）：图层新建/改名/排序/显隐/删除与模板表格
                    表单，点选/悬停与画布双向联动 */}
                <LayerPanel editor={editor} />
                {/* canvas-area：画布覆盖物（标尺/参考线/对齐浮条）的宿主级定位上下
                    文。覆盖物是 CanvasSurface 的兄弟而非子元素——画布事件桥全在
                    .cn-surface 上，覆盖物点击不会透进画布。 */}
                <div className="canvas-area" ref={canvasAreaRef}>
                    <CanvasSurface editor={editor} onReady={handleReady} />
                    {/* 参考线/吸附线层：挂点在标尺之前——拖回删除的落点判定
                        （elementFromPoint 命中 data-ruler-*）要求标尺条盖在参考线
                        命中条之上，标尺带内拖回才删得掉 */}
                    <GuidesOverlay editor={editor} ref={guidesHandleRef} />
                    {/* 标尺：顶+左贴边宿主挂载（挂载契约见组件头注）；⇧R 开关随
                        内核注册表自带，宿主零键位代码；拖出参考线四回调转发参考线层 */}
                    <div className="ruler-shell">
                        <Ruler
                            editor={editor}
                            onGuideDragStart={(g) => forwardGuideGesture('begin', g)}
                            onGuideDragMove={(g) => forwardGuideGesture('move', g)}
                            onGuideDragEnd={(g) => forwardGuideGesture('end', g)}
                            onGuideDragCancel={() => guidesHandleRef.current?.cancelGuideDrag()}
                        />
                    </div>
                    {/* 对齐浮条：画布容器顶部居中宿主级挂载，浮于 CanvasSurface 之上；
                        查找会话期由让位装配把壳下移到查找条下方 */}
                    <div className="align-float" ref={alignFloatShellRef}>
                        <AlignFloatBar editor={editor} />
                    </div>
                </div>
                {/* 属性面板（工票 af5f）：schema 驱动 16 字段，选中图层逐字段编辑
                    写回文档；字体清单缝 Provider 注入一次，面板字体控件同源消费 */}
                <FONT_PICKER_KEY.Provider value={fontPickerValue}>
                    <PropertyPanel editor={editor} />
                </FONT_PICKER_KEY.Provider>
            </main>
            {/* 状态栏（工票 bbc9 + 0433 接线）：缩放控件/选中路径/坐标尺寸/schema
                声明态组件内直读；物化在途计数与资源文案经渲染端订阅注入（Materializer
                住 browser-renderer，红线禁绑定包直连），保存态接载入/取出动作的
                clean 基线比较，动作读数 docNote 经宿主注入反馈段 */}
            <StatusBar
                editor={editor}
                pendingCount={pendingCount}
                resourceNote={resourceNote}
                saveState={saveState}
                feedback={docNote}
            />
            {/* 快捷键帮助面板：⌘/ 入口随 useShortcuts 桥、状态栏「快捷键」段按钮随
                StatusBar，双入口共享同一单例 open 态，宿主零键位代码 */}
            <HelpDialog />
        </div>
    )
}

createRoot(document.querySelector('[data-react-page]')!).render(<ReactPage />)
