/**
 * react 目验页（spec 20261201-d840 FR-7/FR-2，工单 20261201-65de/20261201-af5f）。
 *
 * 承载 canvas-editor-react 的人工对等目验：demo 文档与 vue 目验页同源（同一
 * ./demoGraph 模块），画布点选/拖动/缩放/undo/redo/快捷键可用，属性面板（工票
 * af5f：schema 驱动 16 字段）选中图层即可逐字段编辑并写回文档，日/夜主题切换
 * 走 react 包 theme.css（令牌与 vue 包同源，检查脚本锁定）。会话装配走内核既有
 * 注入缝——帧调度器（react 包 createRafScheduler）、字体清单（fontCatalog，经
 * FONT_PICKER_KEY 注入面板字体控件）、数据源声明（setDataSourceSchema，面板
 * 补全/点选器门态）、覆盖画笔（setOverlayPainter：gizmo + 画拉橡皮筋）——与
 * vue 页同语义，内核与 renderer 零改动。浮层组（查找/右键/文本编辑/标尺/参考
 * 线）与图层面板/状态栏随后续工票（fee5/bbc9）补齐挂载。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

// 主题令牌单源（react 包镜像；样式副作用引入 = 包出口 theme.css）+ 宿主
// tailwind 工具类（面板控件 anatomy 配方经 @source 扫描编译——vue 页 main.ts
// 同源装载，令牌在前工具类在后）
import '@hankchen/canvas-editor-react/theme.css'
import './style.css'

import {
    CanvasSurface,
    FONT_PICKER_KEY,
    HelpDialog,
    LayerPanel,
    PropertyPanel,
    StatusBar,
    createRafScheduler,
    drawCreateRubberBand,
    drawSelectionGizmo,
    useCnTheme,
    useHistory,
    useShortcuts,
    type CanvasSurfaceReady,
    type FontPickerContext,
} from '@hankchen/canvas-editor-react'
import { Materializer, applyViewportTransform, canvasFontCssFamily, drawResourceMarkers } from '@hankchen/canvas-browser-renderer'
import { createMeasureTextMeasurerFactory, decodeGraph } from '@hankchen/canvas'
import { EditorSession, memoizeTextPolicies, type FontCatalogEntry, type OverlayPainter, type UploadFile } from '@hankchen/canvas-editor'

import { GridBackdropBackend } from './gridBackdrop'
import { DEMO_GRAPH_JSON } from './demoGraph'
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
    const assemblyRef = useRef<Assembly | null>(null)
    useShortcuts(editor)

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
        // 资源物化标识 → gizmo → 画拉橡皮筋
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
            drawResourceMarkers(overlayCtx, args.doc, materializer.state)
            drawSelectionGizmo(overlayCtx, editor, args)
            drawCreateRubberBand(overlayCtx, editor, args)
        }
        editor.setOverlayPainter(overlayPainter)

        const unsubscribes = [
            // 物化就绪即补绘（资源图片异步装载）+ 在途计数喂状态栏
            materializer.subscribe(() => {
                setPendingCount(materializer.pendingCount)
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

        const doc = decodeGraph(JSON.parse(DEMO_GRAPH_JSON))
        editor.openDocument(doc)
        materializer.materialize(doc)
        editor.fitToSurface() // 初始进入：整页 fit-min 语义
        setDocNote('demo 已载入（证书模板）：点选/拖动/缩放/⌘Z 撤销/快捷键/属性面板逐字段编辑可用')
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
                <button
                    type="button"
                    data-react-undo
                    disabled={!canUndo}
                    onClick={() => editor.undo()}
                >
                    撤销 ⌘Z
                </button>
                <button
                    type="button"
                    data-react-redo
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
                <CanvasSurface editor={editor} onReady={handleReady} />
                {/* 属性面板（工票 af5f）：schema 驱动 16 字段，选中图层逐字段编辑
                    写回文档；字体清单缝 Provider 注入一次，面板字体控件同源消费 */}
                <FONT_PICKER_KEY.Provider value={fontPickerValue}>
                    <PropertyPanel editor={editor} />
                </FONT_PICKER_KEY.Provider>
            </main>
            {/* 状态栏（工票 bbc9）：缩放控件/选中路径/坐标尺寸/schema 声明态组件内
                直读；物化在途计数经渲染端订阅注入（Materializer 住 browser-renderer，
                红线禁绑定包直连），动作读数 docNote 经宿主注入反馈段。资源/保存两段
                待宿主接入打开/保存动作时接线（缺省隐藏）。 */}
            <StatusBar editor={editor} pendingCount={pendingCount} feedback={docNote} />
            {/* 快捷键帮助面板：⌘/ 入口随 useShortcuts 桥、状态栏「快捷键」段按钮随
                StatusBar，双入口共享同一单例 open 态，宿主零键位代码 */}
            <HelpDialog />
        </div>
    )
}

createRoot(document.querySelector('[data-react-page]')!).render(<ReactPage />)
