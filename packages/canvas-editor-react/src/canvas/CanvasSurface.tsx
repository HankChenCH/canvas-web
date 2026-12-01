/// <reference lib="dom" />

/**
 * <CanvasSurface>：双层画布表面组件（react 首批——vue 包 CanvasSurface.vue 的
 * React 移植，spec 20261201-d840 实现决策 3「组件面按域镜像」）。
 *
 * - 内容层 + gizmo 覆盖层两层 canvas，覆盖层 pointer-events: none；
 *   重绘全部由 editor 会话内部合帧驱动（组件不订阅 store 驱动重绘）。
 * - 事件桥：wheel 三态语义（classifyWheel）→ 会话相机动作；中键/空格+左键/左键
 *   拖空白拖拽平移；左键点选与拖动（selectAt/beginDrag/dragTo/endDrag）、八柄
 *   缩放（命中柄 beginResize/resizeTo/endResize，柄面优先于图层命中——点柄不再
 *   改选）、hover 跟随、Escape 升级选择归属链——全部经内核意图级 API，组件只做
 *   坐标与指针状态翻译。Alt+拖快速复制：pointerdown 读 altKey 且命中层可复制
 *   （canCopyLayerAt）→ beginDrag 携 copy 标记，不可复制目标/未按 Alt 走现状路径。
 * - 画拉建层：武装态（ui.armedCreate）左键按下优先开画拉——压过柄面命中与图层
 *   命中（画布全面即画布拉面）；空格+左键/中键平移不受影响。pointermove →
 *   createTo（橡皮筋纯视觉，画笔由宿主组合 drawCreateRubberBand 呈现）、
 *   pointerup → endCreate 落库、Esc → cancelCreate（窗口 Esc 守卫：武装/画拉态
 *   先解除武装，不走选择升级链）。武装态 crosshair 光标。
 * - 拖文件入画布：dragover 只收 image/*（声明可放置 + 高亮提示）；drop 释放点
 *   折算场景点，逐个 DOM Image 解码自然尺寸后 uploadImageAsLayer({at, size})，
 *   多文件 +16px 级联；canUpload=false 静默忽略 + 状态栏瞬时反馈。
 * - 呈现环境：ResizeObserver 重设视口尺寸、分辨率媒体查询监听 dpr 变更并重设
 *   物理缓冲（缩放物理像素清晰）；contextlost/restored 强制全量重绘。
 * - DOM 装配完成后经 onReady 回调交出两层 canvas，宿主在其回调里构建渲染后端、
 *   打开文档（playground react 页的用法）。
 * - 浮层组（工票 fee5）：TextEditingOverlay（双击进入、编辑中指针分流与提交前置）、
 *   ContextMenu（右键命中选中 → 视口坐标开菜单；Escape/画布点按/动作执行即关）、
 *   FindBar（开合随内核查找会话，Esc 两路关闭——输入框内归面板键面、焦点漂出经
 *   本组件窗口监听转发）；画拉落库文本层自动进入编辑（「画框即打字」）；拖文件
 *   入画布前先提交编辑会话。标尺/参考线层/对齐浮条是宿主级覆盖物（画布事件桥全
 *   在 .cn-surface 上，覆盖物点击不透进画布），归宿主页面挂载。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { classifyWheel, type EditorSession, type LayerType, type ResizeHandle } from '@hankchen/canvas-editor'

import { isEditableEventTarget, isTextEntryTarget } from '../shared/editableTarget'
import { uploadFileFromDom } from '../shared/uploadFile'
import { useTransientFeedback } from '../shared/useTransientFeedback'
import { ContextMenu, type ContextMenuHandle } from './ContextMenu'
import { FindBar, type FindBarHandle } from './FindBar'
import { RESIZE_HANDLE_CURSORS } from './resizeHandles'
import { TextEditingOverlay, type TextEditingOverlayHandle } from './TextEditingOverlay'
import { watchDprChanges } from './useDpr'
import './surface.css'

export interface CanvasSurfaceReady {
    contentCanvas: HTMLCanvasElement
    overlayCanvas: HTMLCanvasElement
}

export interface CanvasSurfaceProps {
    /** 编辑会话（宿主构造并持有；组件卸载即 detach 双层表面） */
    editor: EditorSession
    /** DOM 装配完成（双层 canvas 就绪）回调：宿主构建渲染后端、打开文档 */
    onReady?: (surface: CanvasSurfaceReady) => void
}

/** 多文件拖放的级联偏移（场景 px，spec 决策 6） */
const DROP_CASCADE_PX = 16

export function CanvasSurface({ editor, onReady }: CanvasSurfaceProps): ReactNode {
    const hostRef = useRef<HTMLDivElement | null>(null)
    const contentRef = useRef<HTMLCanvasElement | null>(null)
    const overlayRef = useRef<HTMLCanvasElement | null>(null)
    const textEditRef = useRef<TextEditingOverlayHandle | null>(null)
    const contextMenuRef = useRef<ContextMenuHandle | null>(null)
    const findBarRef = useRef<FindBarHandle | null>(null)

    /**
     * 空格按住态双轨：ref 是事件处理器读的同步真值（监听器不重绑、无过期闭包），
     * state 是光标呈现用的渲染镜像（ref 变化不触发重渲染——「可平移」光标要可见）。
     */
    const spaceHeld = useRef(false)
    const [spaceHeldVisual, setSpaceHeldVisual] = useState(false)
    const [panning, setPanning] = useState(false)
    /**
     * 八柄光标：悬停命中柄或抓柄拖拽中呈对应 resize 光标。拖拽中的光标在
     * pointerdown 一次定死（快速拖出柄面不闪烁），pointerup 清除。
     */
    const [hoverHandle, setHoverHandle] = useState<ResizeHandle | null>(null)
    const [activeResizeHandle, setActiveResizeHandle] = useState<ResizeHandle | null>(null)
    /**
     * 画拉建层：armedCreate 经订阅桥进本地 state（光标响应式），creating 是画拉
     * 会话中的光标一次定死标志（同 activeResizeHandle 先例）。
     */
    const [armedCreate, setArmedCreate] = useState<LayerType | null>(editor.store.ui.armedCreate)
    const [creating, setCreating] = useState(false)
    /** 拖文件悬停高亮（dragover 期间提示可松手，drop/离开即撤） */
    const [dragActive, setDragActive] = useState(false)
    const dropFeedback = useTransientFeedback()

    // onReady 经 ref 供装配 effect 读取：宿主传内联回调也不会导致装配重跑
    const onReadyRef = useRef(onReady)
    useEffect(() => {
        onReadyRef.current = onReady
    })

    // ---- 装配与事件桥（一次装配，随 editor 更换重建；卸载全量 teardown） ----
    useEffect(() => {
        const host = hostRef.current
        const content = contentRef.current
        const overlay = overlayRef.current
        if (!host || !content || !overlay) return

        const teardown: (() => void)[] = []

        // ---- 呈现环境：尺寸 / dpr / 物理缓冲 ----
        const resizeBuffers = () => {
            const dpr = window.devicePixelRatio
            const width = Math.max(1, Math.round(host.clientWidth * dpr))
            const height = Math.max(1, Math.round(host.clientHeight * dpr))
            for (const canvas of [content, overlay]) {
                // 赋 width/height 会同步清空物理缓冲（MDN：赋同值也 reset）
                if (canvas.width !== width) canvas.width = width
                if (canvas.height !== height) canvas.height = height
            }
            // 清空与补绘背靠背（canvas-web-render-perf 工单 01）：ResizeObserver 回调在
            // 帧生命周期中晚于 rAF 回调、先于 paint——若等下一帧才重绘，清空的缓冲必然
            // 可见一帧空白。此处同步排空挂起帧补绘；常态下此刻无挂起（排空空转），
            // 恰有无关挂起重绘时提前兑现也无损——绘的本就是 rAF 要绘的同一表面
            editor.flushPendingFrames()
        }

        const applySurfaceSize = () => {
            editor.setSurfaceSize(host.clientWidth, host.clientHeight)
            resizeBuffers()
        }

        editor.setDevicePixelRatio(window.devicePixelRatio)
        applySurfaceSize()

        // 武装待命层型桥进本地 state（画拉建层光标响应式）：doc 分支一并重读——
        // openDocument 重置族随清但只发 doc 通知（store.reset 语义）
        const unsubscribeArmed = editor.subscribe((change) => {
            if (change.scope === 'doc' || (change.scope === 'ui' && change.branch === 'armedCreate')) {
                setArmedCreate(editor.store.ui.armedCreate)
            }
        })
        teardown.push(unsubscribeArmed)

        const observer = new ResizeObserver(applySurfaceSize)
        observer.observe(host)
        teardown.push(() => observer.disconnect())

        // dpr 变更（跨屏拖动 / 页面缩放）经分辨率媒体查询自再注册（useDpr 共用口径）
        const stopDpr = watchDprChanges(() => {
            editor.setDevicePixelRatio(window.devicePixelRatio)
            resizeBuffers()
        })
        teardown.push(stopDpr)

        // ---- 事件桥 ----
        const hostPoint = (e: WheelEvent | PointerEvent | MouseEvent): { x: number; y: number } => {
            const rect = host.getBoundingClientRect()
            return { x: e.clientX - rect.left, y: e.clientY - rect.top }
        }

        // deltaMode 折算系数：行/页单位（Firefox）换算成近似像素再进相机
        const deltaModeScale = (e: WheelEvent): number => {
            if (e.deltaMode === 1) return 16
            if (e.deltaMode === 2) return 100
            return 1
        }

        const onWheel = (e: WheelEvent) => {
            // 画布导航独占滚轮：拦下 ctrl+wheel 的浏览器页面缩放与 plain wheel 的页面滚动
            e.preventDefault()
            const scale = deltaModeScale(e)
            const point = hostPoint(e)
            const intent = classifyWheel(e)
            if (intent === 'zoom') {
                editor.zoomByWheel(point.x, point.y, e.deltaY * scale)
            } else if (intent === 'pan-x') {
                // Mac 的 shift+wheel 常给 deltaX；有 deltaY 时优先（excalidraw 同款）。
                // 滚轮是「滚动」语义：delta 正 = 视口移向场景正方向，与拖拽增量反号
                editor.panBy(-(e.deltaY || e.deltaX) * scale, 0)
            } else {
                editor.panBy(-e.deltaX * scale, -e.deltaY * scale)
            }
        }
        host.addEventListener('wheel', onWheel, { passive: false })
        teardown.push(() => host.removeEventListener('wheel', onWheel))

        // 拖拽平移（中键/空格+左键）与选择/拖动/八柄缩放/画拉建层（左键）共用一个
        // 活跃指针：mode 'pan' 抓取相机，'drag' 移动选中图层，'resize' 八柄缩放，
        // 'create' 画拉建层（橡皮筋手势，落库与建后行为在抬手收口）
        let active: { id: number; mode: 'pan' | 'drag' | 'resize' | 'create' } | null = null
        let last: { x: number; y: number } = { x: 0, y: 0 }

        const sceneAt = (e: PointerEvent) => {
            const point = hostPoint(e)
            return editor.toScenePoint(point.x, point.y)
        }

        const onPointerDown = (e: PointerEvent) => {
            contextMenuRef.current?.close() // 菜单内点按被 stop 拦下，到这里的都是菜单外
            if (active !== null) return
            const wantPan = e.button === 1 || (e.button === 0 && spaceHeld.current)
            if (wantPan) {
                e.preventDefault()
                active = { id: e.pointerId, mode: 'pan' }
                last = { x: e.clientX, y: e.clientY }
                setPanning(true)
                host.setPointerCapture(e.pointerId)
                return
            }
            if (e.button !== 0) return
            // 文本编辑中：textarea 内的指针交给编辑光标（不点选/拖动）；画布其他处
            // 先提交编辑（「点画布其他处」退出路径），同一次点按继续点选
            if (textEditRef.current?.isEditing()) {
                if (textEditRef.current.ownsEventTarget(e.target)) return
                textEditRef.current.commitEditing()
            }
            e.preventDefault()
            const sceneBeforeSelect = sceneAt(e)
            // 画拉建层：武装态左键按下优先开画拉——压过柄面命中与图层命中（武装态
            // 画布全面即画布拉面）。未武装由内核空转防御返回 false，落回常规柄面/
            // 命中路径
            if (editor.beginLayerCreate(sceneBeforeSelect.x, sceneBeforeSelect.y)) {
                active = { id: e.pointerId, mode: 'create' }
                setCreating(true)
                setHoverHandle(null)
                host.setPointerCapture(e.pointerId)
                return
            }
            // 八柄缩放：选中框柄面优先于图层命中——点柄不再改选/开拖动；命中即开
            // 缩放会话（内核校验可用柄与锁定），光标一次定死随抓取走
            const handle = editor.resizeHandleAt(sceneBeforeSelect.x, sceneBeforeSelect.y)
            const selection = editor.store.ui.selection
            if (handle !== null && selection !== null && editor.beginResize(selection, handle, sceneBeforeSelect.x, sceneBeforeSelect.y)) {
                active = { id: e.pointerId, mode: 'resize' }
                setActiveResizeHandle(handle)
                setHoverHandle(null)
                host.setPointerCapture(e.pointerId)
                return
            }
            // 点选：命中即选中（画布与后续面板同源），命中层同时进入拖动会话；
            // 未命中 = 整段手势转平移——手势模式 pointerdown 一次性定死，配合
            // setPointerCapture 途中扫过图层不变异；点击（无位移）空白的取消选中
            // 已由 selectAt(null) 即时完成，拖动才动相机。Alt+按下：命中层可复制
            // 才携 copy 标记（修饰键起点一次性判定，会话内定死）；不可复制目标
            // （行/格）静默忽略 Alt 走普通拖动，未命中照旧转平移
            const scene = sceneAt(e)
            const path = editor.selectAt(scene.x, scene.y)
            if (path && editor.beginDrag(path, scene.x, scene.y, { copy: e.altKey && editor.canCopyLayerAt(path) })) {
                active = { id: e.pointerId, mode: 'drag' }
                host.setPointerCapture(e.pointerId)
                return
            }
            if (path === null) {
                active = { id: e.pointerId, mode: 'pan' }
                last = { x: e.clientX, y: e.clientY }
                setPanning(true)
                host.setPointerCapture(e.pointerId)
            }
        }

        const onPointerMove = (e: PointerEvent) => {
            if (active !== null) {
                if (e.pointerId !== active.id) return
                if (active.mode === 'pan') {
                    // 抓取语义：内容跟随指针（拖向右 = 相机向左）
                    editor.panBy(e.clientX - last.x, e.clientY - last.y)
                    last = { x: e.clientX, y: e.clientY }
                } else if (active.mode === 'resize') {
                    const scene = sceneAt(e)
                    // Shift 等比缩放：指针事件现成字段逐帧透传，仅图片层生效与其余
                    // 语义全归内核
                    editor.resizeTo(scene.x, scene.y, e.shiftKey)
                } else if (active.mode === 'create') {
                    // 画拉求位：橡皮筋纯视觉，吸附轴回显在内核 createTo 内回写
                    // ui.snapAxes（浮层通道归 fee5）；Shift 瞬时反转建层比例槽态，
                    // 逐帧透传同 resize
                    const scene = sceneAt(e)
                    editor.createTo(scene.x, scene.y, e.shiftKey)
                } else {
                    const scene = sceneAt(e)
                    editor.dragTo(scene.x, scene.y)
                }
                return
            }
            // 无手势时悬停跟随：柄面命中呈 resize 光标（hover 高亮让位——柄下
            // hover 框是噪声）；其余走图层 hover（值等短路在内核，移动中不重绘）
            const scene = sceneAt(e)
            const handle = editor.resizeHandleAt(scene.x, scene.y)
            setHoverHandle(handle)
            if (handle !== null) {
                editor.setHovered(null)
                return
            }
            editor.hoverAt(scene.x, scene.y)
        }

        const onPointerUp = (e: PointerEvent) => {
            if (active === null || e.pointerId !== active.id) return
            if (active.mode === 'drag') {
                editor.endDrag() // 闭合 mergeKey 事务：一次拖动 = 一步历史
            } else if (active.mode === 'resize') {
                editor.endResize() // 闭合缩放事务：一次八柄手势 = 一步历史
                setActiveResizeHandle(null)
            } else if (active.mode === 'create') {
                // 画拉落库：死区分流在内核，返回新层路径；文本层画完直接打字
                // （「画框即打字」）——类型校验归内核 beginTextEdit（非文本层返回
                // false 仅选中），绑定层不重复判定
                setCreating(false)
                const createdPath = editor.endCreate()
                if (createdPath !== null) textEditRef.current?.beginTextEdit(createdPath)
            } else {
                setPanning(false)
            }
            active = null
            if (host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId)
        }

        // 中键默认行为（自动滚动）在 mousedown 阶段拦
        const onMouseDown = (e: MouseEvent) => {
            if (e.button === 1) e.preventDefault()
        }

        // 指针离场清 hover 与柄光标（拖动/缩放/平移中由抓取接管，无需处理）
        const onPointerLeave = () => {
            if (active === null) {
                editor.setHovered(null)
                setHoverHandle(null)
            }
        }

        host.addEventListener('pointerdown', onPointerDown)
        host.addEventListener('pointermove', onPointerMove)
        host.addEventListener('pointerup', onPointerUp)
        host.addEventListener('pointercancel', onPointerUp)
        host.addEventListener('pointerleave', onPointerLeave)
        host.addEventListener('mousedown', onMouseDown)
        // 双击进入文本编辑：场景点命中 TextLayer 才生效（内核校验类型）
        const onDblClick = (e: MouseEvent) => {
            const point = hostPoint(e)
            const scene = editor.toScenePoint(point.x, point.y)
            textEditRef.current?.beginAt(scene.x, scene.y)
        }
        host.addEventListener('dblclick', onDblClick)
        teardown.push(() => host.removeEventListener('dblclick', onDblClick))
        teardown.push(() => {
            host.removeEventListener('pointerdown', onPointerDown)
            host.removeEventListener('pointermove', onPointerMove)
            host.removeEventListener('pointerup', onPointerUp)
            host.removeEventListener('pointercancel', onPointerUp)
            host.removeEventListener('pointerleave', onPointerLeave)
            host.removeEventListener('mousedown', onMouseDown)
        })

        // 右键菜单：命中即右键选中（excalidraw 同款）并按视口坐标开菜单；未中先按
        // 底图候选兜底解析（豁免使头根覆盖图片层自身盒退出命中面，「转为画布背景」
        // 要能选中它），仍无目标才关菜单。左键点选路径不经过这里，命中豁免行为零
        // 改动。编辑中与左键同流：textarea 外右键先提交编辑再点选（防菜单在编辑态
        // 删层）；textarea 内右键交浏览器原生菜单（文本编辑的原生操作面）。
        const onContextMenu = (e: MouseEvent) => {
            if (textEditRef.current?.isEditing()) {
                if (textEditRef.current.ownsEventTarget(e.target)) return
                textEditRef.current.commitEditing()
            }
            e.preventDefault()
            const point = hostPoint(e)
            const scene = editor.toScenePoint(point.x, point.y)
            const target = editor.hitTest(scene.x, scene.y) ?? editor.baseImageAt(scene.x, scene.y)
            editor.setSelection(target)
            if (target === null) {
                contextMenuRef.current?.close()
                return
            }
            contextMenuRef.current?.openAt(point.x, point.y)
        }
        host.addEventListener('contextmenu', onContextMenu)
        teardown.push(() => host.removeEventListener('contextmenu', onContextMenu))

        // 空格按住跟踪（窗口级：焦点可能在页面任意处）；可编辑元素/按钮不拦
        // （判定与快捷键让路同一口径：editableTarget.isEditableEventTarget）
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code !== 'Space' || e.repeat || isEditableEventTarget(e.target)) return
            e.preventDefault() // 空格默认滚动页面
            spaceHeld.current = true
            setSpaceHeldVisual(true)
        }
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.code === 'Space') {
                spaceHeld.current = false
                setSpaceHeldVisual(false)
            }
        }
        // Escape 升级选择归属链（格→行→表→清空）；输入法/文本录入元素内不拦
        // （INPUT/TEXTAREA/SELECT 的 Esc 属原生控件语义——IME 取消、下拉收起，
        // 编辑中 textarea 的提交走其自身键面守卫）；按钮焦点不拦（按钮让路快捷键
        // 但不消耗 Esc）——顺带关右键菜单与查找条（浮层先例协议——焦点漂出查找条
        // 输入框时 Esc 由窗口监听转发关闭）。武装/画拉态守卫前置：Esc 先解除
        // 武装/取消画拉即收口——不走选择升级链、不动浮层（建层或 Esc 即解除）
        const onEscape = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || isTextEntryTarget(e.target)) return
            if (editor.store.ui.armedCreate !== null || editor.store.ui.create !== null) {
                editor.cancelCreate()
                return
            }
            contextMenuRef.current?.close()
            findBarRef.current?.close()
            editor.escapeSelection()
        }
        window.addEventListener('keydown', onKeyDown)
        window.addEventListener('keyup', onKeyUp)
        window.addEventListener('keydown', onEscape)
        teardown.push(() => {
            window.removeEventListener('keydown', onKeyDown)
            window.removeEventListener('keyup', onKeyUp)
            window.removeEventListener('keydown', onEscape)
        })

        // ---- 拖文件入画布：只收 image/*，松手处上传建层 ----

        /** dataTransfer 是否携带图片文件（dragover 期 items 只可读 kind/type，够过滤用） */
        const carriesImageFile = (e: DragEvent): boolean => {
            const items = e.dataTransfer?.items
            if (!items) return false
            for (let i = 0; i < items.length; i += 1) {
                const item = items[i]
                if (item !== undefined && item.kind === 'file' && item.type.startsWith('image/')) return true
            }
            return false
        }

        const onDragOver = (e: DragEvent) => {
            if (!carriesImageFile(e)) return // 非图片拖拽不接管：不声明可放置即无 drop
            e.preventDefault()
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
            setDragActive(true)
        }

        const onDragLeave = (e: DragEvent) => {
            // 掠过宿主内子元素（canvas/overlay）也派发 dragleave：仍在宿主内不撤高亮
            if (e.relatedTarget !== null && host.contains(e.relatedTarget as Node)) return
            setDragActive(false)
        }

        const onDrop = (e: DragEvent) => {
            // 浏览器缺省把拖放的图片当导航打开——无论内容如何都拦下
            e.preventDefault()
            setDragActive(false)
            const files: File[] = []
            const list = e.dataTransfer?.files
            for (let i = 0; list !== undefined && i < list.length; i += 1) {
                const file = list[i]
                if (file !== undefined && file.type.startsWith('image/')) files.push(file)
            }
            if (files.length === 0) return // 非图片拖放：静默忽略
            if (!editor.canUpload) {
                // 宿主未注入上传实现：静默忽略 + 状态栏瞬时反馈（对外只用「上传」语义）
                dropFeedback.show('上传不可用：未接入上传实现，图片未添加')
                return
            }
            // 文本编辑会话中先提交编辑（右键菜单 onContextMenu 同款前置；drop 没有
            // 原生文本操作面，textarea 上松手同样提交）
            if (textEditRef.current?.isEditing()) textEditRef.current.commitEditing()
            void dropFilesAsLayers(files, hostPoint(e))
        }

        /**
         * DOM Image 解码图片自然尺寸（1:1 落盒的 size 来源；绑定层允 DOM，内核无
         * DOM）。解码失败 reject，由调用方统一反馈。
         */
        const decodeImageSize = (file: File): Promise<{ width: number; height: number }> =>
            new Promise((resolve, reject) => {
                const url = URL.createObjectURL(file)
                const image = new Image()
                image.onload = () => {
                    URL.revokeObjectURL(url)
                    resolve({ width: image.naturalWidth, height: image.naturalHeight })
                }
                image.onerror = () => {
                    URL.revokeObjectURL(url)
                    reject(new Error(`无法解码图片：${file.name}`))
                }
                image.src = url
            })

        /**
         * 逐个解码自然尺寸后按序上传：盒左上角对准释放点、1:1 不缩放，多文件级联
         * 偏移。批处理语义：任一文件解码/上传失败即中止剩余文件（已完成的层保留、
         * 各自成步），错误进状态栏瞬时反馈——与内核「上传失败异常上抛、文档不动」
         * 的对接口径一致。
         */
        const dropFilesAsLayers = async (dropped: readonly File[], point: { x: number; y: number }) => {
            const scene = editor.toScenePoint(point.x, point.y)
            for (let i = 0; i < dropped.length; i += 1) {
                const file = dropped[i]
                if (!file) continue
                try {
                    const size = await decodeImageSize(file)
                    await editor.uploadImageAsLayer(await uploadFileFromDom(file), {
                        at: { x: scene.x + i * DROP_CASCADE_PX, y: scene.y + i * DROP_CASCADE_PX },
                        size,
                    })
                } catch (error) {
                    dropFeedback.show(`上传失败：${error instanceof Error ? error.message : String(error)}`)
                    return
                }
            }
        }

        host.addEventListener('dragover', onDragOver)
        host.addEventListener('dragleave', onDragLeave)
        host.addEventListener('drop', onDrop)
        teardown.push(() => {
            host.removeEventListener('dragover', onDragOver)
            host.removeEventListener('dragleave', onDragLeave)
            host.removeEventListener('drop', onDrop)
        })

        // 2D context 丢失（GPU 进程崩溃等）：preventDefault() 声明可恢复（MDN——不拦即
        // 永久丢失，contextrestored 不会来）；恢复后绘图缓冲被清空，强制全量重绘补视口。
        // 缓冲尺寸（width/height 属性）在丢恢复间保持，无需重设；期间的 dpr 变更由
        // 上方媒体查询监听自行补齐。
        const onContextRestored = () => editor.invalidate('both')
        const onContextLost = (e: Event) => e.preventDefault()
        content.addEventListener('contextlost', onContextLost)
        content.addEventListener('contextrestored', onContextRestored)
        overlay.addEventListener('contextlost', onContextLost)
        overlay.addEventListener('contextrestored', onContextRestored)
        teardown.push(() => {
            content.removeEventListener('contextlost', onContextLost)
            content.removeEventListener('contextrestored', onContextRestored)
            overlay.removeEventListener('contextlost', onContextLost)
            overlay.removeEventListener('contextrestored', onContextRestored)
        })

        onReadyRef.current?.({ contentCanvas: content, overlayCanvas: overlay })

        return () => {
            teardown.forEach((fn) => fn())
            teardown.length = 0
            editor.detachSurfaces()
        }
    }, [editor])

    const handle = activeResizeHandle ?? hoverHandle
    const cursorClass = panning ? 'cn-surface--panning' : spaceHeldVisual ? 'cn-surface--pannable' : ''
    const cursorStyle = (() => {
        if (panning) return undefined // 平移中 grabbing 类生效（柄/武装光标让位）
        // 武装待命/画拉中呈 crosshair（武装态画布全面即画布拉面）；空格按住转平移
        // 光标同让位
        if (armedCreate !== null || creating) {
            return spaceHeldVisual ? undefined : { cursor: 'crosshair' as const }
        }
        return handle === null ? undefined : { cursor: RESIZE_HANDLE_CURSORS[handle] }
    })()

    return (
        <div ref={hostRef} className={`cn-surface ${cursorClass}`.trim()} style={cursorStyle}>
            <canvas ref={contentRef} className="cn-surface__canvas"></canvas>
            <canvas ref={overlayRef} className="cn-surface__canvas cn-surface__canvas--overlay"></canvas>
            {/* 文本编辑 overlay：双击进入、四路提交漏斗、编辑工具条 */}
            <TextEditingOverlay editor={editor} ref={textEditRef} />
            {/* 右键菜单：右键命中选中 → 视口坐标开菜单；Escape/画布点按/动作即关 */}
            <ContextMenu editor={editor} ref={contextMenuRef} />
            {/* 查找条：开合随内核查找会话，⌘F 经 useShortcuts 桥分派 beginFind 后在
                此呈现；Esc（含焦点漂出输入框的窗口转发）/聚焦归面板 */}
            <FindBar editor={editor} ref={findBarRef} />
            {/* 拖文件悬停高亮：提示可松手；不拦事件（drop 落宿主） */}
            {dragActive ? (
                <div className="cn-surface__drop-hint" data-drop-hint>
                    <span className="cn-surface__drop-hint-text">松开以上传图片</span>
                </div>
            ) : null}
        </div>
    )
}
