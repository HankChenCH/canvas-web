/**
 * StatusBar：状态栏（vue 包 status-bar/StatusBar.vue 同源镜像，全壳读数归口）。
 *
 * - 缩放百分比：ui.viewport 分支通知驱动（useViewport 切片桥）——交互控件形态：
 *   点击弹出五项菜单（100% 复位/适应画布/适应选区/放大/缩小，步进 = zoomAt 视口
 *   中心 ×/÷1.25 的 playground 浮条先例收编），菜单迁 shared 下拉底座
 *   （DropdownMenu trigger render-prop 自绘 % 读数触发钮 + direction="up" 贴视口
 *   底缘向上弹层；data-zoom-* 目验钩子沿浮条命名经 item dataAttrs 透传）；
 * - 选中图层路径：ui.selection 分支驱动（useSelection）+ formatLayerPath；
 * - 物化进行数：宿主注入 prop（Materializer 住 browser-renderer，红线禁止绑定包
 *   直连——宿主订阅物化状态后在途计数传入），0 时该段隐藏；
 * - 坐标尺寸段：组件内部由文档 position（resolveLayer）+ layerBoxAt 解析盒计算
 *   `x=… y=… · 宽×高 · 锚点 …`，选择变更与拖动文档事务实时联动（useDoc/
 *   useSelection 双桥驱动），未选中隐藏；
 * - 资源状态段：宿主注入文案 prop（资源就绪/物化中/失败 N 项），缺省隐藏；
 * - 保存态段：宿主注入 saveState prop（● 未保存 / ○ 已保存），未接线隐藏；
 * - schema 声明态段：组件直读 ui 分支（已注入顶层 N 键 / 被拒带明细 / 未注入，
 *   三态分明），恒显；
 * - 瞬时反馈段：宿主注入动作结果/错误文案 prop + 包内瞬时反馈单例
 *   （useTransientFeedback——canvas 域拖放被忽略的降级提示等包内来源），宿主文案
 *   优先、包内瞬时补位，缺省隐藏；
 * - 「快捷键」段按钮：useShortcutsHelp 单例开合（帮助面板第二入口，⌘/ 走
 *   useShortcuts 桥同态；HelpDialog 由宿主挂载渲染）。
 *
 * 路径格式化 formatLayerPath（纯函数另有单测）/ 坐标格式化 formatLayerGeometry
 * （经本组件 mount 测试覆盖格式与取整）。
 */
import { useMemo, type ReactNode } from 'react'

import type { EditorSession } from '@hankchen/canvas-editor'
import { resolveLayer } from '@hankchen/canvas-editor'

import { DropdownMenu } from '../shared/DropdownMenu'
import type { DropdownMenuEntry } from '../shared/useDropdownMenu'
import { useDataSourceSchema, useDataSourceSchemaRejection } from '../shared/useDataSourceSchema'
import { detectShortcutPlatform, shortcutActionLabel } from '../shared/shortcutsHelp'
import { useSelection } from '../shared/useSelection'
import { useShortcutsHelp } from '../shared/useShortcutsHelp'
import { useTransientFeedback } from '../shared/useTransientFeedback'
import { useViewport } from '../shared/useViewport'
import { formatLayerPath } from './layerPathLabel'
import { formatLayerGeometry } from './layerGeometryLabel'
import { useDoc } from '../shared/useDoc'
import './StatusBar.css'

export interface StatusBarProps {
    editor: EditorSession
    /** 宿主注入的物化在途计数（Materializer 住渲染端包，宿主订阅后传入）；0 隐藏 */
    pendingCount?: number
    /** 宿主注入的资源状态文案（资源就绪/物化中 N/失败 N 项）；空串隐藏 */
    resourceNote?: string
    /** 宿主注入的保存态；未接线（undefined）隐藏 */
    saveState?: 'dirty' | 'clean'
    /** 宿主注入的瞬时反馈文案（保存/打开/导出/上传/schema 动作结果与错误）；空串隐藏 */
    feedback?: string
}

export function StatusBar({ editor, pendingCount = 0, resourceNote = '', saveState, feedback = '' }: StatusBarProps): ReactNode {
    const viewport = useViewport(editor)
    const selection = useSelection(editor)
    const doc = useDoc(editor)
    const dataSourceSchema = useDataSourceSchema(editor)
    const dataSourceSchemaRejection = useDataSourceSchemaRejection(editor)

    const zoomPercent = Math.round(viewport.zoom * 100)
    const selectionLabel = selection === null ? '未选中图层' : formatLayerPath(selection)

    /** 坐标尺寸段：文档 position + 解析盒；未选中/解析不到/无盒隐藏 */
    const geometryLabel = useMemo<string | null>(() => {
        if (selection === null || doc === null) return null
        const layer = resolveLayer(doc, selection)
        const box = editor.layerBoxAt(selection)
        if (layer === null || box === null) return null
        return formatLayerGeometry(layer.position, box)
    }, [doc, editor, selection])

    /**
     * schema 声明态段：组件直读 ui 分支（经切片桥响应式，声明随会话，openDocument
     * 不重置）。三态分明：已注入（顶层键数）/ 被拒（教学明细）/ 未注入——被拒与
     * 未注入此前混显「无候选」，宿主无从察觉声明本身有问题。
     */
    let schemaLabel: string
    if (dataSourceSchema !== null) {
        schemaLabel = `schema 已注入顶层 ${dataSourceSchema.properties?.size ?? 0} 键`
    } else {
        schemaLabel = dataSourceSchemaRejection === null ? 'schema 未注入' : `schema 声明被拒：${dataSourceSchemaRejection.detail}`
    }

    /** 帮助面板单例开合（「快捷键」段按钮；⌘/ 走 useShortcuts 桥共享同一 open 态） */
    const { toggle: toggleHelp } = useShortcutsHelp()

    /** 键位提示按宿主平台渲染两形态（⌘/ 或 Ctrl+/）：直查注册表，文案不另抄键位；
     *  平台不会话中变更，挂载时求值一次 */
    const helpTitle = `快捷键帮助（${shortcutActionLabel('helpShortcuts', detectShortcutPlatform())}）`

    /** 包内瞬时反馈单例：canvas 域拖放降级等直写，这里补位显示 */
    const transient = useTransientFeedback()

    /** 反馈段读数：宿主注入文案优先（宿主动作语义、长驻），否则包内瞬时反馈补位 */
    const feedbackText = feedback !== '' ? feedback : transient.message

    /** 缩放步进（playground 浮条先例收编）：以视口中心为锚 ×/÷ 因子，平移不跳变 */
    function zoomBy(factor: number): void {
        const { width, height } = editor.getSurfaceSize()
        editor.zoomAt(width / 2, height / 2, viewport.zoom * factor)
    }

    /** 缩放菜单项：五项动作与迁移前逐项一致；data-zoom-* 目验钩子沿浮条命名经
     *  dataAttrs 透传，放大/缩小 title 承载中心锚说明 */
    const zoomItems: DropdownMenuEntry[] = [
        { label: '100%', dataAttrs: { 'data-zoom-100': '' }, run: () => editor.resetZoom() },
        { label: '适应画布', dataAttrs: { 'data-zoom-fit': '' }, run: () => editor.fitToSurface() },
        { label: '适应选区', dataAttrs: { 'data-zoom-fit-selection': '' }, run: () => editor.fitToSelection() },
        { label: '放大', title: '放大（以视口中心为锚）', dataAttrs: { 'data-zoom-in': '' }, run: () => zoomBy(1.25) },
        { label: '缩小', title: '缩小（以视口中心为锚）', dataAttrs: { 'data-zoom-out': '' }, run: () => zoomBy(1 / 1.25) },
    ]

    return (
        <footer className="cn-statusbar" role="status" aria-label="编辑器状态栏">
            {/* 缩放控件：trigger render-prop 自绘 % 读数触发钮（观感沿状态栏段），
                direction="up" 贴视口底缘向上弹层；点外/Esc 收与键盘导航归底座 */}
            <DropdownMenu
                label="缩放"
                direction="up"
                items={zoomItems}
                trigger={(slot) => (
                    <button
                        ref={(el) => {
                            slot.triggerRef(el)
                        }}
                        type="button"
                        className="cn-statusbar__segment cn-statusbar__zoom-trigger"
                        data-zoom
                        aria-haspopup="menu"
                        aria-expanded={slot.open}
                        title="缩放"
                        onClick={() => slot.toggle()}
                        onKeyDown={(event) => slot.onKeydown(event)}
                    >
                        {zoomPercent}%
                    </button>
                )}
            />
            <span className="cn-statusbar__divider" aria-hidden="true"></span>
            <span className="cn-statusbar__segment" data-selection>{selectionLabel}</span>
            {pendingCount > 0 && (
                <>
                    <span className="cn-statusbar__divider" aria-hidden="true"></span>
                    <span className="cn-statusbar__segment cn-statusbar__segment--pending" data-pending>
                        物化中 {pendingCount}
                    </span>
                </>
            )}
            {geometryLabel !== null && (
                <>
                    <span className="cn-statusbar__divider" aria-hidden="true"></span>
                    <span className="cn-statusbar__segment" data-geometry>{geometryLabel}</span>
                </>
            )}
            {resourceNote !== '' && (
                <>
                    <span className="cn-statusbar__divider" aria-hidden="true"></span>
                    <span className="cn-statusbar__segment" data-resource>{resourceNote}</span>
                </>
            )}
            {saveState !== undefined && (
                <>
                    <span className="cn-statusbar__divider" aria-hidden="true"></span>
                    <span className="cn-statusbar__segment" data-save>
                        {saveState === 'dirty' ? '● 未保存' : '○ 已保存'}
                    </span>
                </>
            )}
            <span className="cn-statusbar__divider" aria-hidden="true"></span>
            <span className="cn-statusbar__segment" data-schema>{schemaLabel}</span>
            {feedbackText !== '' && (
                <>
                    <span className="cn-statusbar__divider" aria-hidden="true"></span>
                    <span className="cn-statusbar__segment" data-feedback>{feedbackText}</span>
                </>
            )}
            <span className="cn-statusbar__divider" aria-hidden="true"></span>
            <button
                type="button"
                className="cn-statusbar__segment cn-statusbar__help"
                data-help
                aria-haspopup="dialog"
                title={helpTitle}
                onClick={toggleHelp}
            >
                快捷键
            </button>
        </footer>
    )
}
