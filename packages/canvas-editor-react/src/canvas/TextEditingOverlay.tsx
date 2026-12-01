/**
 * TextEditingOverlay：文本编辑 textarea overlay（工票 20261201-fee5 AC2，vue 包
 * canvas/TextEditingOverlay.vue 同源镜像；工单 11 + edit-overlay-toolbar 工单 03
 * + expression-syntax-diagnostics 工单 02 家法）。
 *
 * - 渲染在 CanvasSurface 宿主内（与两层 canvas 同一定位上下文），编辑中把
 *   textarea 精确对位到图层盒上（换算与相机跟随在 useTextEditing 的 style 里）；
 * - IME 全交浏览器：composition 事件由 DOM 原生处理；提交键守卫（Esc /
 *   Ctrl+Enter）以**原生监听**挂 textarea，且在补全 composable 的键面监听之前
 *   注册（挂载回调先于 composable targetRef 执行）——候选窗里按 Esc 只操作候选、
 *   Ctrl/Cmd+Enter 提交优先于候选接受，与 vue 版模板监听先于 composable 挂载的
 *   次序语义对位（React 合成事件委托在根容器，晚于元素原生监听，不能承载该
 *   次序约束）；
 * - 非受控语义：初值经 defaultValue 在进入编辑时注入一次，此后键入实况只住
 *   textarea；例外是草稿接管——会话期旁门内容写（查找替换等程序化写）命中编辑
 *   层时全量替换草稿为文档新值（draftSeq 驱动），退出提交仍以 textarea 实况为准。
 *   React 非受控 value 不随渲染回写：zoom/相机变化只更新 style prop，元素不重建
 *   （key 只随路径），光标 selection 天然不丢（vue 版的防御性保存/恢复由非受控
 *   语义天然成立，合成中无 setSelectionRange 路径故无 IME 打断面）；
 * - 四条退出路径（Esc / Ctrl+Enter / blur / 点画布他处）经 useTextEditing 收拢到
 *   内核 commitTextEdit 漏斗；暴露给表面组件的 handle 供指针桥分流；
 * - 编辑浮层工具条 + 表达式补全接线：工具条随编辑会话开合（屏幕恒定尺寸，翻转/
 *   钳制换算在 useTextEditing.toolbarStyle，激活态随会话 expressionMode）；补全
 *   浮层绑编辑 textarea——enabled = 会话表达式模式（静态恒闭零配对，工具条切换
 *   实时翻转），候选源与面板同源（expressionCompletionSource ∘
 *   expressionFieldContext：模板格内容 row. 上下文自动正确），锚点测量传画布
 *   zoom 折算；Esc 合流——浮层开着只关浮层（补全浮层自身路径），关着才提交；
 * - 表达式语法诊断（shared useExpressionDiagnostics 同缝）：textarea 非受控走
 *   监听同步；诊断在表达式会话期恒算，汇总文案驱动框顶提示条（挂工具条左端
 *   外侧、背离图层盒一侧，被动展示不劫持指针；提交语义不变——无效表达式仍按
 *   内核行为落库，标错只解释不阻断）。
 */
import { useCallback, useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react'

import type { EditorSession, LayerPath } from '@hankchen/canvas-editor'

import { ExpressionCompletionPopup } from '../shared/ExpressionCompletionPopup'
import { expressionCompletionSource, expressionFieldContext } from '../shared/expressionContext'
import { useExpressionCompletion } from '../shared/useExpressionCompletion'
import { expressionDiagnosticHint, useExpressionDiagnostics } from '../shared/useExpressionDiagnostics'
import { EditOverlayToolbar } from './EditOverlayToolbar'
import { useTextEditing } from './useTextEditing'
import './textOverlay.css'

export interface TextEditingOverlayHandle {
    /** 双击入口（表面组件转发）：命中 TextLayer 才进入 */
    beginAt(sceneX: number, sceneY: number): boolean
    /** 路径入口（表面组件转发）：已知路径直接进入编辑——画拉建层的文本层自动进
     *  编辑，内核校验类型 */
    beginTextEdit(path: LayerPath): boolean
    /** 画布点按的显式提交路径（表面组件 pointerdown 调用） */
    commitEditing(): void
    /** 编辑态查询 */
    isEditing(): boolean
    /** 指针目标是否属于编辑中的 textarea 或整条工具条（表面组件分流：两者的指针
     *  都归编辑面——textarea 编辑光标、工具条样式段点按，不点选/拖动/提交） */
    ownsEventTarget(target: EventTarget | null): boolean
}

export interface TextEditingOverlayProps {
    editor: EditorSession
    /** 表面组件持有的分流/提交 handle（React 19 ref 即 prop） */
    ref?: Ref<TextEditingOverlayHandle>
}

export function TextEditingOverlay({ editor, ref }: TextEditingOverlayProps): ReactNode {
    const rootRef = useRef<HTMLDivElement | null>(null)
    const textareaRef = useRef<HTMLTextAreaElement | null>(null)
    const toolbarRootRef = useRef<HTMLDivElement | null>(null)
    const popupRootRef = useRef<HTMLElement | null>(null)

    const binding = useTextEditing(editor, {
        getTextarea: () => textareaRef.current,
        getHost: () => rootRef.current?.parentElement ?? null,
        // 工具条与 textarea 同入豁免集：表面组件 pointerdown 命中工具条任意处不
        // 提交不点选不拖动；根元素也是屏幕恒定尺寸的实测面
        getToolbar: () => toolbarRootRef.current,
    })
    const bindingRef = useRef(binding)
    bindingRef.current = binding

    // pill 激活态与补全 enabled 的单一事实源：内核 textEditLayout.expressionMode
    // （会话模式优先，无会话按层标记态回落——内核消费面）
    const expressionMode = binding.layout?.expressionMode === true

    // 表达式语法诊断：textarea 非受控走监听同步；诊断在表达式会话期恒算
    const { diagnostics, refresh: refreshDiagnostics, targetRef: diagnosticsTargetRef } = useExpressionDiagnostics({
        enabled: () => expressionMode,
    })
    const diagnosticHint = expressionMode ? expressionDiagnosticHint(diagnostics) : ''

    // 表达式补全：候选源与面板同源——schema/文档/路径在求值时直读会话现态；enabled
    // 随会话模式翻转（静态会话恒闭，零补全零配对）
    const completion = useExpressionCompletion({
        enabled: () => expressionMode,
        resolve: (expr) => {
            const schema = editor.store.ui.dataSourceSchema
            const path = bindingRef.current.editing
            if (schema === null || path === null) return null
            const source = expressionCompletionSource(schema, expressionFieldContext(schema, editor.store.doc, path))
            if (source === null) return null
            return source(expr)
        },
        popupEl: () => popupRootRef.current,
        // 锚点折算：画布 textarea 在 transform: scale(zoom) 系
        scale: () => bindingRef.current.scale,
    })

    // ---- 提交键守卫：原生监听先于补全 composable 键面注册（次序语义见头注） ----

    /** 补全浮层开合的最新快照（Esc 合流判定面）：渲染期同步，键面读时略滞后——
     *  滞后方向恒为「视为开着」（保守不提交），与「Esc 只关浮层」语义一致 */
    const popupStateRef = useRef(completion.popup)
    popupStateRef.current = completion.popup

    const onGuardCompositionStart = useCallback(() => bindingRef.current.setComposing(true), [])
    const onGuardCompositionEnd = useCallback(() => bindingRef.current.setComposing(false), [])
    const onGuardKeydown = useCallback((e: KeyboardEvent): void => {
        if (e.isComposing || e.keyCode === 229) return
        const isCommitKey = e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))
        if (!isCommitKey) return
        if (e.key === 'Escape' && popupStateRef.current.open) return
        e.preventDefault()
        bindingRef.current.commitNow()
    }, [])

    const guardElRef = useRef<HTMLTextAreaElement | null>(null)
    const setTextarea = useCallback(
        (node: HTMLTextAreaElement | null): void => {
            const prev = guardElRef.current
            if (prev === node) return
            if (prev !== null) {
                prev.removeEventListener('keydown', onGuardKeydown)
                prev.removeEventListener('compositionstart', onGuardCompositionStart)
                prev.removeEventListener('compositionend', onGuardCompositionEnd)
            }
            guardElRef.current = node
            textareaRef.current = node
            if (node !== null) {
                // 守卫先挂（先于下方 composable 的键面监听注册）
                node.addEventListener('keydown', onGuardKeydown)
                node.addEventListener('compositionstart', onGuardCompositionStart)
                node.addEventListener('compositionend', onGuardCompositionEnd)
            }
            diagnosticsTargetRef(node)
            completion.targetRef(node)
        },
        [onGuardKeydown, onGuardCompositionStart, onGuardCompositionEnd, diagnosticsTargetRef, completion.targetRef],
    )

    // 进入编辑：挂载后聚焦全选（双击进入 = 重写入口，与主流编辑器同款；初值已经
    // defaultValue 注入）。preventScroll：画布外图层进入编辑不拽动页面。
    const editingKey = binding.editing?.join('\u001f') ?? null
    useEffect(() => {
        if (editingKey === null) return
        const el = textareaRef.current
        if (el === null) return
        el.focus({ preventScroll: true })
        el.select()
        // 程序化写值（defaultValue）不走 input：诊断显式同步（初值即诊断面）
        refreshDiagnostics()
    }, [editingKey, refreshDiagnostics])

    // 草稿接管：旁门内容写命中编辑层 → 内核递增 draftSeq，此处全量替换 textarea
    // 草稿为文档新值并刷新表达式诊断——替换结果出现在正在编辑的框里，退出提交仍
    // 以草稿为准、任何方向不丢字。pill 翻标志不递增（草稿不动，键入实况保持）。
    const lastDraftSeqRef = useRef<number | undefined>(undefined)
    useEffect(() => {
        const seq = binding.draftSeq
        const prev = lastDraftSeqRef.current
        lastDraftSeqRef.current = seq
        // undefined = 会话不在场/未接管过（pill 翻标志与进入编辑不动序号）；
        // prev === undefined 的首次接管合法（undefined → 1 即首次旁门写）
        if (seq === undefined || seq === prev) return
        const el = textareaRef.current
        const layout = binding.layout
        if (el === null || layout === null) return
        el.value = layout.text
        refreshDiagnostics()
    }, [binding.draftSeq, binding.layout, refreshDiagnostics])

    // 表面组件分流 handle（ref 即 prop；每次渲染重建，闭包恒为现值）
    useImperativeHandle(ref, () => ({
        beginAt: (sceneX: number, sceneY: number) => bindingRef.current.beginAt(sceneX, sceneY),
        beginTextEdit: (path: LayerPath) => bindingRef.current.beginTextEdit(path),
        commitEditing: () => bindingRef.current.commitNow(),
        isEditing: () => bindingRef.current.editing !== null,
        ownsEventTarget: (target: EventTarget | null) => bindingRef.current.ownsEventTarget(target),
    }))

    const layout = binding.layout

    return (
        <div ref={rootRef} className="cn-text-overlay">
            {binding.editing !== null && binding.style !== null && layout !== null ? (
                <textarea
                    key={binding.editing.join('\u001f')}
                    ref={setTextarea}
                    className="cn-text-overlay__textarea"
                    style={binding.style}
                    defaultValue={layout.text}
                    wrap={binding.style.whiteSpace === 'pre' ? 'off' : 'soft'}
                    spellCheck={false}
                    autoComplete="off"
                    onBlur={() => bindingRef.current.armBlurCommit()}
                ></textarea>
            ) : null}
            {/* 编辑浮层工具条：随编辑会话开合（与 textarea 同生共死），悬挂图层框
                上缘中点、屏幕恒定尺寸（换算在 useTextEditing.toolbarStyle）；显示
                值全部投影自内核 textEditLayout（与面板同源无分叉），写入上抛
                updateStyleField（面板同门权威写） */}
            {binding.editing !== null && binding.toolbarStyle !== null && layout !== null ? (
                <EditOverlayToolbar
                    style={binding.toolbarStyle}
                    mode={expressionMode ? 'expression' : 'static'}
                    font={layout.font}
                    fontSize={layout.fontSize}
                    fontColor={layout.fontColor}
                    horizontalAlign={layout.horizontalAlign}
                    verticalAlign={layout.verticalAlign}
                    autowrap={layout.autowrap}
                    rootRef={(el) => {
                        toolbarRootRef.current = el
                    }}
                    onModeChange={(value) => bindingRef.current.setExpressionMode(value === 'expression')}
                    onStyleWrite={(w) => bindingRef.current.updateStyleField(w.key, w.value, w.final)}
                />
            ) : null}
            {/* 表达式语法诊断提示条：挂工具条左端外侧、背离图层盒一侧（翻转随动），
                被动展示不劫持指针；提交语义不变（无效表达式仍按内核行为落库，标错
                只解释不阻断） */}
            {binding.editing !== null && diagnosticHint !== '' ? (
                <span className="cn-text-overlay__diagnostic" style={binding.toolbarTagStyle ?? undefined}>
                    {diagnosticHint}
                </span>
            ) : null}
            {/* 表达式补全浮层：portal 到 body，表达式会话才可开 */}
            <ExpressionCompletionPopup
                state={completion.popup}
                onSelect={(index) => completion.accept(index)}
                rootRef={(el) => {
                    popupRootRef.current = el
                }}
            />
        </div>
    )
}
