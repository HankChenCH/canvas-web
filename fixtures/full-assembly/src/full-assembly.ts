/**
 * 全装配类型夹具（护栏腿 2，spec 20261201-ecbe FR-1 / need 20261201-0a77）：
 * 宿主把五件装配齐的类型面——Canvas2DBackend + Materializer + 字体注册 +
 * 导出 API + EditorSession.attachContentBackend——只过 `tsc --noEmit`，
 * 不执行渲染（运行时语义归包内单测与 e2e，spec 非目标「不做夹具运行时执行」）。
 *
 * 护栏语义：装配缝同名异义消解后的自洽组合——本文件对 workspace 源码
 * （workspace 模式）与 npm 发布物（registry 模式，票 20261201-7903）都应全绿；
 * 旧名 `setImage` 装配在镜像形态上必须红（负向变体由消费方临时注入，不落本仓）。
 */
import { decodeGraph } from '@hankchen/canvas'
import { EditorSession } from '@hankchen/canvas-editor'
import {
    Canvas2DBackend,
    Materializer,
    canvasFontCssFamily,
    createBrowserLoaders,
    exportPreviewPng,
} from '@hankchen/canvas-browser-renderer'

/** 帧源在宿主：内核 FrameScheduler 形状（回调 → 取消函数）的 rAF 版
 * （绑定层 createRafScheduler 同款；夹具不依赖具体框架绑定包，宿主自带帧源） */
function createRafScheduler(): (callback: () => void) => () => void {
    return (callback) => {
        const handle = window.requestAnimationFrame(() => callback())
        return () => window.cancelAnimationFrame(handle)
    }
}

// ---- 装配链（五件齐） ----

const surface = document.createElement('canvas')
const contentCtx = surface.getContext('2d')
if (!contentCtx) throw new Error('2D 上下文不可用（夹具面要求可建 2D 上下文）')

// 1. Canvas2DBackend：渲染后端（五原语 + 形状能力口）
const backend = new Canvas2DBackend(contentCtx)

// 2. EditorSession：headless 内核。字体注册清单在会话建立时声明
//    （清单 ≠ 物化，装载走渲染端物化管线）
const editor = new EditorSession({
    scheduleFrame: createRafScheduler(),
    fontCatalog: [{ label: '演示字体', ref: '/fonts/demo.ttf' }],
})

// 3. Materializer：资源物化状态机——默认浏览器装载器（图片 crossOrigin /
//    字体 FontFace / QR data URL），装载完成回写后端（putImage / setFontFamily）
const materializer = new Materializer(backend, { loaders: createBrowserLoaders() })
const unsubscribeState = materializer.subscribe(() => {
    // 真实宿主接线：资源就绪/失败都补一次重绘（占位态随物化落定消失）
    editor.invalidate('both')
})

// 4. 装配缝：后端挂进编辑器会话——registry 类型缝隙（need 20261201-0a77）的
//    受伤点；改名前 Canvas2DBackend 装到此处即 TS2345
editor.attachContentBackend(backend)

// 5. 字体注册（宿主侧）：文本度量器的族名派生与物化注册同源（canvasFontCssFamily）
const DEMO_FONT_REF = '/fonts/demo.ttf'
const measureCtx = document.createElement('canvas').getContext('2d')
if (measureCtx) measureCtx.font = `12px ${canvasFontCssFamily(DEMO_FONT_REF)}`

// ---- 文档打开 → 物化 → 预览导出 ----

const SAMPLE_GRAPH = {
    canvas: { width: 100, height: 100 },
    layers: [
        {
            type: 'ImageLayer',
            spec: { shape: { width: 100, height: 100 } },
            data: { value: '/logo.png' },
        },
    ],
}

editor.openDocument(decodeGraph(SAMPLE_GRAPH))

// 宿主直供图源：已解码图片可先经登记缝预载（物化器之外的宿主填充口；
// 3.0.0 起该登记缝名为 putImage——旧名 setImage 见包 CHANGELOG 映射）
const preloadedLogo = new Image()
backend.putImage('/logo.png', preloadedLogo)

/** 物化补调度 → 排空 → 预览导出（导出消费预览视图，与画布所见一致） */
async function exportPreview(): Promise<void> {
    const doc = editor.store.doc
    if (!doc) return
    materializer.materialize(doc)
    await materializer.whenSettled()
    const view = editor.previewCanvas
    if (!view) return
    const result = await exportPreviewPng(view, backend)
    console.log(`预览 PNG ${result.width}x${result.height}（预览图，非终图）`)
}

void exportPreview()

/** 宿主卸载时解绑物化订阅（装配链的对称收尾面） */
export function disposeHost(): void {
    unsubscribeState()
}
