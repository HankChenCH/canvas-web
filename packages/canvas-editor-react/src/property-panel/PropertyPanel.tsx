/**
 * <PropertyPanel>：schema 驱动属性面板（vue 包 PropertyPanel.vue 同源镜像）。
 * 订阅 = store 切片（usePropertyPanel），表单按字段描述注册表自动生成；一切
 * 编辑经 commit 分派内核 action（updateSpec/updateData/updateCanvasProp），
 * 面板零直改。注册表没有的字段不渲染、不告警。
 *
 * 两条块级/复合路由（layer-panel-ux 工票 03，域内展示决策）：
 * - control === 'anchor'：锚点折叠区（默认收起 + 9 点微缩图），不经
 *   PropertyField 的 label+control 行布局，直接渲染注册表条目；
 * - control === 'pair'：两列语义行仍经 PropertyField 分发，额外下发
 *   pairDisplays（自适应禁用态替代显示），子字段提交经 sub-commit 回归
 *   同一条 commit 管线。
 *
 * 视觉：暗色「精密仪器」检视面板——设计令牌单源见 theme.css（作用域在
 * .cn-props 根，夜间缺省 + 日间覆盖随 html 主题信号切换）；工具类由宿主
 * tailwind 经 @source 编译。
 */
import { useMemo, type ReactNode } from 'react'

import type { Anchor, EditorSession, ResourceStatus } from '@hankchen/canvas-editor'

import { canvasFieldTarget, layerFieldTarget, pairItemKey, readField, type FieldDef, type FieldDisplay } from './fieldSchema'
import { AnchorDisclosureField } from './fields/AnchorDisclosureField'
import { IMAGE_UPLOAD_KEY } from './imageUpload'
import { qrDensityHint } from './qrDensityHint'
import { usePropertyPanel } from './usePropertyPanel'
import { PropertyField } from './PropertyField'
import type { CompletionSource } from '../shared/completion'
import { useViewport } from '../shared/useViewport'

export function PropertyPanel({ editor }: { editor: EditorSession }): ReactNode {
    const panel = usePropertyPanel(editor)
    // 视口切片：QR 密度提示按屏幕域判定（盒文档宽 × zoom），缩放越阈提示随动消隐
    const viewport = useViewport(editor)

    /**
     * 按字段分发对应候选源（rows-path-picker 工单 03）：rowsPath 控件走点选器
     * 专用源（rowsPathSource，起点三分流 + 剪枝枚举件），其余字段（data 门）走
     * 表达式源——两源互不串场。
     */
    function fieldCompletionSource(field: FieldDef): CompletionSource | null {
        return field.control === 'rowsPath' ? panel.rowsPathSource : panel.completionSource
    }

    /**
     * QR 值字段的密度提示（呈现镜像，判定数据来自共享评估纯函数）：仅二维码内容
     * 字段行下发——选中小盒 QR 呈不可扫提示与建议盒宽数值，盒放大/缩放越阈即消。
     * 随选中层、盒与视口缩放联动（viewport 在 visibleSections 依赖数组）。
     */
    function fieldDensityHint(field: FieldDef): string | undefined {
        if (field.control !== 'resourceValue') return undefined
        return qrDensityHint(panel.layer, panel.layerBox, viewport.zoom) ?? undefined
    }

    /**
     * 会话内容独占（ADR 0019）：编辑会话期内容面锁定的编辑中提示（弱提示行视
     * 觉，与 padding hint 同通道）。仅 data 字段下发——锁定面 = 内容字段与模式
     * 段，样式/几何字段照常 live。
     */
    const CONTENT_LOCK_HINT = '内容编辑中：请在画布编辑框内修改，退出后此处更新'

    const visibleSections = useMemo<readonly RenderSection[]>(() => {
        // 目标对象：选中层优先（经 layerFieldTarget 读取投影——fit 缺省回显
        // cover，image-fit 工单 05）；仅当确无选择时回退画布（选中存在但解析
        // 失败说明选择已失效——此时不渲染画布字段，避免展示一份提交不进去的表
        // 单）。画布经 canvasFieldTarget 读取投影（canvas-background 工单 04）
        const target =
            panel.layer !== null
                ? layerFieldTarget(panel.layer)
                : panel.selection !== null
                  ? null
                  : canvasFieldTarget(panel.canvas)
        if (target === null) return []
        const scope = panel.selection?.join('.') ?? 'canvas'
        // 行级动态提示只对图层级目标求值（谓词签名收图层；画布级无 hint 面）
        const hintTarget = panel.layer
        const statuses = panel.resourceStatuses
        const result: RenderSection[] = []
        for (const section of panel.sections) {
            const fields: RenderField[] = []
            for (const field of section.fields) {
                const read = readField(target, field.key)
                // 未知字段：不渲染、不告警（权威字段过滤的读侧兜底）
                if (!read.ok) continue
                const locked = panel.contentLocked && field.data === true
                fields.push({
                    key: `${scope}:${field.key.join('.')}`,
                    field,
                    value: read.value,
                    // 模式显示经桥派生：锁定期随会话活标志（pill 翻转实时随动），
                    // 否则随层标记态（单一事实源）
                    dataMode: field.data === true ? (panel.isDataMarked(field) ? 'expression' : 'static') : undefined,
                    locked,
                    // 锁定期行提示让位编辑中提示（锁定 ≠ 信息错误：来源说清楚）；
                    // 未锁定时 QR 值字段优先密度提示（互斥：该字段无 schema hint）
                    hint:
                        locked
                            ? CONTENT_LOCK_HINT
                            : fieldDensityHint(field) ??
                              (field.hint !== undefined && hintTarget !== null
                                ? (field.hint(hintTarget, statuses) ?? undefined)
                                : undefined),
                    resourceStatus:
                        field.control === 'imageSrc' && typeof read.value === 'string' && read.value !== ''
                            ? statuses[read.value]
                            : undefined,
                    drifted: field.control === 'rowsPath' ? panel.rowsPathDrifted : undefined,
                })
            }
            if (fields.length > 0) result.push({ title: section.title, fields })
        }
        return result
        // CONTENT_LOCK_HINT 是模块内常量字面，不构成依赖
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [panel.layer, panel.selection, panel.canvas, panel.sections, panel.contentLocked, panel.isDataMarked, panel.resourceStatuses, panel.rowsPathDrifted, viewport.zoom])

    /**
     * pair 自适应列的禁用态替代显示：自适应开 → layerBoxAt 解析值（gizmo 同
     * 源）。高自适应为工票 03 落地，宽自适应随自然宽求值补齐——盒几何同源解
     * 析，两列同一视觉语言。模板子树是预览盒，preview 标记驱动斜体 + 悬停说
     * 明的区分展示。显示键按注册表推导（auto.key → 盒维度映射），不硬编码键串。
     */
    const pairDisplays = useMemo<Record<string, FieldDisplay>>(() => {
        const displays: Record<string, FieldDisplay> = {}
        const box = panel.layerBox
        const layer = panel.layer
        if (box === null || layer === null) return displays

        // auto.key（相对 pair 值对象）→ 该 flag 开启时的解析维度；只收集开着的 flag
        const resolved = new Map<string, number>()
        if (layer.shape.autoWidth) resolved.set('autoWidth', Math.round(box.width * 100) / 100)
        if (layer.shape.autoHeight) resolved.set('autoHeight', Math.round(box.height * 100) / 100)
        if (resolved.size === 0) return displays

        for (const section of panel.sections) {
            for (const field of section.fields) {
                for (const item of field.items ?? []) {
                    const value = item.auto !== undefined ? resolved.get(item.auto.key.join('.')) : undefined
                    if (value === undefined) continue
                    displays[pairItemKey(field, item).join('.')] = {
                        value,
                        preview: panel.isPreviewBox,
                    }
                }
            }
        }
        return displays
    }, [panel.layerBox, panel.layer, panel.sections, panel.isPreviewBox])

    function toggleAnchorExpanded(): void {
        panel.setAnchorExpanded(!panel.anchorExpanded)
    }

    const isLayer = panel.layer !== null
    const typeBadge = (() => {
        const layer = panel.layer
        if (layer !== null) return layer.type
        return panel.canvas !== null ? 'Canvas' : '—'
    })()

    return (
        <aside className="cn-props flex w-[288px] shrink-0 flex-col overflow-y-auto rounded-xl border border-cn-line bg-cn-bg text-cn-fg shadow-(--cn-shadow-md)">
            {/* 图片上传控件缝：canUpload 与裸上传动作都是会话能力——面板以持有的
                EditorSession 提供一次，宿主零接线（上传实现仍归宿主注入的
                uploadHandler）；控件树任意深度 useContext 取用 */}
            <IMAGE_UPLOAD_KEY.Provider value={{ canUpload: editor.canUpload, uploadImage: (file) => editor.uploadImage(file) }}>
                {/* 面板头：目标徽标（type 名）+ 标题 */}
                <header className="sticky top-0 z-10 border-b border-cn-line bg-cn-bg-elevated/95 px-3.5 py-2.5 backdrop-blur-sm">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded border border-cn-accent/25 bg-cn-accent-soft px-1.5 py-0.5 font-mono text-[10px] leading-4 text-cn-accent">
                            <i className="size-1.5 rounded-full bg-cn-accent" aria-hidden="true"></i>
                            {typeBadge}
                        </span>
                        <span className="text-[12px] font-medium tracking-wide text-cn-fg/90">{isLayer ? '图层属性' : '画布属性'}</span>
                    </div>
                </header>

                {visibleSections.length === 0 && (
                    <p className="mx-3.5 my-4 rounded-lg border border-dashed border-cn-line px-3 py-6 text-center text-[11px] leading-5 text-cn-muted">
                        打开文档后可编辑属性
                    </p>
                )}

                {visibleSections.map((section) => (
                    <section key={section.title} className="cn-props__section border-b border-cn-line/70 px-3.5 py-3 last:border-b-0">
                        <h3 className="cn-props__section-title mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-cn-muted">
                            {section.title}
                        </h3>
                        <div className="flex flex-col gap-2">
                            {section.fields.map((item) => (
                                <ItemRow key={item.key} item={item} panel={panel} fieldCompletionSource={fieldCompletionSource} pairDisplays={pairDisplays} toggleAnchorExpanded={toggleAnchorExpanded} />
                            ))}
                        </div>
                    </section>
                ))}
            </IMAGE_UPLOAD_KEY.Provider>
        </aside>
    )
}

/** 单字段行：锚点 = 块级折叠区直渲染注册表条目；其余经 PropertyField 行布局 */
function ItemRow({
    item,
    panel,
    fieldCompletionSource,
    pairDisplays,
    toggleAnchorExpanded,
}: {
    item: RenderField
    panel: ReturnType<typeof usePropertyPanel>
    fieldCompletionSource: (field: FieldDef) => CompletionSource | null
    pairDisplays: Record<string, FieldDisplay>
    toggleAnchorExpanded: () => void
}): ReactNode {
    if (item.field.control === 'anchor') {
        return (
            <AnchorDisclosureField
                field={item.field}
                modelValue={item.value as Anchor}
                expanded={panel.anchorExpanded}
                onToggle={toggleAnchorExpanded}
                onInput={() => undefined}
                onChange={(value) => panel.commit(item.field, value, true)}
                onSubCommit={panel.commit}
            />
        )
    }
    return (
        <PropertyField
            field={item.field}
            value={item.value}
            dataMode={item.dataMode}
            locked={item.locked}
            hint={item.hint}
            completion={fieldCompletionSource(item.field)}
            displays={pairDisplays}
            resourceStatus={item.resourceStatus}
            drifted={item.drifted}
            onInput={(value) => panel.commit(item.field, value, false)}
            onChange={(value) => panel.commit(item.field, value, true)}
            onToggleMode={() => panel.toggleDataMode(item.field)}
            onSubCommit={panel.commit}
        />
    )
}

interface RenderField {
    /** 渲染键：含选中路径——选择切换即重挂载字段组件（清草稿、闭合本地态） */
    key: string
    field: FieldDef
    value: unknown
    /** 数据字段取值方式（静态值/表达式）；undefined = 非 data 字段 */
    dataMode?: 'static' | 'expression'
    /** 会话内容锁定：编辑会话期 data 字段与模式段 disabled */
    locked?: boolean
    /** 行级动态可见提示（schema hint 谓词求值产物）；undefined = 无提示 */
    hint?: string
    /** 字段值的物化态（imageSrc 控件缩略图角标） */
    resourceStatus?: ResourceStatus
    /** rowsPath 控件的漂移态（红描边呈现，菜单不受影响） */
    drifted?: boolean
}

interface RenderSection {
    title: string
    fields: RenderField[]
}
