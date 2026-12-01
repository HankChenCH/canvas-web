/**
 * EditOverlayToolbar：编辑浮层工具条（工票 20261201-fee5，vue 包
 * canvas/EditOverlayToolbar.vue 同源镜像；edit-overlay-toolbar 工单 03/04，
 * edit-toolbar-declutter 工票 03 下拉化形态）——六段单行：内容类型｜字体｜字号｜
 * 字色｜对齐组｜自动换行。
 *
 * - 编辑会话期由 TextEditingOverlay 内挂在图层框上缘中点（翻转/钳制换算在
 *   useTextEditing.toolbarStyle）；选中态不显示（工具条仅编辑会话期存在）。
 *   屏幕恒定尺寸：屏幕坐标定位、无 scale 变换，任何缩放级别下可读可点；字号段
 *   读数恒为场景像素值（文档值，不随 zoom 折算）。
 * - 内容类型下拉：触发钮 = 当前态文字（静态/表达式）+ ▾，菜单两条纯文字项、当前
 *   项打勾；切换语义零变化（仅翻会话标志、零文档变更零历史步）。本组件零状态
 *   （字号输入草稿除外）。
 * - 五组样式段：显示值全部来自 props（TextEditingOverlay 投影内核 textEditLayout
 *   ——面板/工具条双入口同源，state 无分叉）；写入上抛 onStyleWrite 归绑定层
 *   updateStyleField（面板同门权威写）。合并语义与面板一致——select/change 类一次
 *   点击 = final 收口一步；拾色拖动 input live 合并、change 收口；字号步进连续点按
 *   合并。重复选当前值不上报（零历史步守卫保留）。
 * - 触发钮归输入件同门（onPointerDown stopPropagation 放行夺焦）——时序约束：窗口
 *   捕获桥 pointerdown 置 blur 豁免、pointerup 复位；夺焦 blur 必须落在豁免窗内，
 *   否则点开下拉/聚焦输入框即触发延迟提交、会话当场退出。stop 只阻断根的
 *   preventDefault，不阻断窗口捕获桥（capture 先于目标段）——豁免判定
 *   （ownsEventTarget 覆盖整条工具条）仍由表面组件 pointerdown 处理器亲见。
 * - data-* 目验钩子映射：data-content-pill 段上；data-pill-static/expression →
 *   内容类型菜单项；data-toolbar-align-horizontal/vertical → 对齐轴触发钮；
 *   data-align-h/v=<值> → 对齐菜单项；data-toolbar-font / -font-size(-dec/-inc) /
 *   -font-color / -autowrap 同名段。
 * - 视觉令牌自带主题（消费 theme.css 共享令牌，根类 .cn-edit-toolbar 在主题消费
 *   根类清单内）。
 */
import type { LucideIcon } from 'lucide-react'
import {
    AlignCenterHorizontal,
    AlignCenterVertical,
    AlignEndHorizontal,
    AlignEndVertical,
    AlignStartHorizontal,
    AlignStartVertical,
    Minus,
    Plus,
    TextWrap,
} from 'lucide-react'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'

import {
    HORIZONTAL_ALIGNS,
    VERTICAL_ALIGNS,
    type HorizontalAlign,
    type VerticalAlign,
} from '@hankchen/canvas-editor'

import { injectFontPicker } from '../shared/fontPicker'
import { PanelIcon } from '../shared/PanelIcon'
import { Tooltip } from '../shared/Tooltip'
import { DropdownMenu } from '../shared/DropdownMenu'
import { type DropdownMenuEntry } from '../shared/useDropdownMenu'
import './editToolbar.css'

export interface EditOverlayToolbarProps {
    /** 当前会话模式（ui.editing.expression 投影）：触发钮文字与菜单勾选随之 */
    mode: 'static' | 'expression'
    /** 字体引用（textEditLayout.font 原串；空串 = 内置默认字体） */
    font: string
    /** 场景字号（读数恒场景像素，不随 zoom 折算） */
    fontSize: number
    fontColor: string
    horizontalAlign: HorizontalAlign
    verticalAlign: VerticalAlign
    autowrap: boolean
    /** 工具条定位样式（useTextEditing.toolbarStyle：屏幕恒定系屏幕坐标直定位） */
    style?: CSSProperties
    /** 根元素回调（宿主转交 useTextEditing 入豁免集与实测尺寸） */
    rootRef?: (el: HTMLDivElement | null) => void
    /** 内容类型切换上抛（绑定层 setExpressionMode） */
    onModeChange?: (value: 'static' | 'expression') => void
    /**
     * 样式段写上抛（权威写归绑定层）：key = 图层内字段路径（updateSpec 键面，
     * fieldSchema 同一约定）；final = 收口（change/blur，false = live 合并）
     */
    onStyleWrite?: (write: { key: readonly string[]; value: unknown; final: boolean }) => void
}

/** 两项静态定义：label 是唯一文案源——触发钮当前态文字与菜单项同查此表 */
const MODES: readonly { value: 'static' | 'expression'; label: string }[] = [
    { value: 'static', label: '静态' },
    { value: 'expression', label: '表达式' },
]

const HALIGN_META: Record<HorizontalAlign, { icon: LucideIcon; label: string }> = {
    left: { icon: AlignStartVertical, label: '左对齐' },
    center: { icon: AlignCenterVertical, label: '居中对齐' },
    right: { icon: AlignEndVertical, label: '右对齐' },
}

const VALIGN_META: Record<VerticalAlign, { icon: LucideIcon; label: string }> = {
    top: { icon: AlignStartHorizontal, label: '顶对齐' },
    center: { icon: AlignCenterHorizontal, label: '居中对齐' },
    bottom: { icon: AlignEndHorizontal, label: '底对齐' },
}

const SIZE_MIN = 1

export function EditOverlayToolbar({
    mode,
    font,
    fontSize,
    fontColor,
    horizontalAlign,
    verticalAlign,
    autowrap,
    style,
    rootRef,
    onModeChange,
    onStyleWrite,
}: EditOverlayToolbarProps): ReactNode {
    function write(key: readonly string[], value: unknown, final: boolean): void {
        onStyleWrite?.({ key, value, final })
    }

    /** 触发钮文字 = 当前项 label（自 MODES 查表派生，不另设文案字面量） */
    const modeLabel = MODES.find((candidate) => candidate.value === mode)?.label ?? mode

    // ---- 内容类型下拉段：菜单项 = 原 pill 键面，data-pill-* 挂菜单项 ----

    const contentTypeItems: readonly DropdownMenuEntry[] = MODES.map((candidate) => ({
        label: candidate.label,
        checked: candidate.value === mode,
        dataAttrs: { [`data-pill-${candidate.value}`]: 'true' },
        run: () => {
            if (candidate.value !== mode) onModeChange?.(candidate.value)
        },
    }))

    // ---- 字体下拉段（清单经 shared fontPicker 注入缝；未注入退化两态可选） ----

    const picker = injectFontPicker()

    /** 下拉选项：内置默认（空引用）+ 清单条目 + 清单外的当前引用原样保留（FontField 同门） */
    const fontOptions = (() => {
        const list: Array<{ label: string; value: string }> = [{ label: '内置默认字体', value: '' }]
        if (picker !== null) {
            for (const entry of picker.entries) {
                if (entry.ref !== '') list.push({ label: entry.label, value: entry.ref })
            }
        }
        if (font !== '' && !list.some((option) => option.value === font)) {
            list.push({ label: describeRef(font), value: font })
        }
        return list
    })()

    function onFontChange(event: React.ChangeEvent<HTMLSelectElement>): void {
        // 一次选择 = 收口一步（AlignField 同门）
        write(['font'], event.target.value, true)
    }

    // ---- 字号步进段（− / 场景 px 读数 / +）：草稿语义 NumberField 同门 ----

    const [sizeDraft, setSizeDraft] = useState(String(fontSize))
    const [sizeFocused, setSizeFocused] = useState(false)

    // 聚焦中的草稿是用户输入现场，外部变更（实时提交回声除外——值已一致）不打扰
    useEffect(() => {
        if (!sizeFocused) setSizeDraft(String(fontSize))
    }, [fontSize, sizeFocused])

    function clampSize(value: number): number {
        return Math.max(SIZE_MIN, Math.trunc(value))
    }

    /** 空串/非数字串视为未成形输入（Number('') === 0 会把清空误提交为 0） */
    function parseSize(input: HTMLInputElement): number | null {
        if (input.value.trim() === '') return null
        const parsed = Number(input.value)
        return Number.isFinite(parsed) ? parsed : null
    }

    function onSizeInput(event: React.ChangeEvent<HTMLInputElement>): void {
        const input = event.target
        setSizeDraft(input.value)
        const parsed = parseSize(input)
        if (parsed === null) return
        write(['fontSize'], clampSize(parsed), false) // live 合并（面板数字输入同门）
    }

    /** change/blur 收口（双发幂等）：草稿自愈为钳位后的提交值；非法值回显文档值 */
    function onSizeFinish(event: React.ChangeEvent<HTMLInputElement>): void {
        const input = event.target
        const parsed = parseSize(input)
        if (parsed === null) {
            setSizeDraft(String(fontSize))
            return
        }
        const value = clampSize(parsed)
        setSizeDraft(String(value))
        write(['fontSize'], value, true)
    }

    function stepSize(delta: number): void {
        const value = clampSize(fontSize + delta)
        // 聚焦中也同步草稿：步进是显式定值动作，覆盖输入现场（否则 blur 收口会把
        // 输入框里的旧值重新写回，吞掉步进）
        setSizeDraft(String(value))
        // 连续点按合并一步历史（内核 nudge 同门开放键：靠收口/其它事务断开闭合）
        write(['fontSize'], value, false)
    }

    // ---- 字色拾色段（原生取色器快捷拾色；拖动 live 合并、change 收口） ----

    /** 取色器只认 #rrggbb，非 hex 色串（rgba()/命名色）回退黑（文档值原样保留） */
    const swatchHex = /^#[0-9a-fA-F]{6}$/.test(fontColor) ? fontColor : '#000000'

    function onColorInput(event: React.ChangeEvent<HTMLInputElement>): void {
        write(['fontColor'], event.target.value, false)
    }

    function onColorChange(event: React.ChangeEvent<HTMLInputElement>): void {
        write(['fontColor'], event.target.value, true)
    }

    // ---- 对齐组两下拉：菜单项 = 图标 + 常显文字 + 当前项打勾 ----

    const hAlignItems: readonly DropdownMenuEntry[] = HORIZONTAL_ALIGNS.map((value) => ({
        label: HALIGN_META[value].label,
        icon: HALIGN_META[value].icon,
        checked: value === horizontalAlign,
        dataAttrs: { 'data-align-h': value },
        run: () => pickAlign('horizontal', value),
    }))

    const vAlignItems: readonly DropdownMenuEntry[] = VERTICAL_ALIGNS.map((value) => ({
        label: VALIGN_META[value].label,
        icon: VALIGN_META[value].icon,
        checked: value === verticalAlign,
        dataAttrs: { 'data-align-v': value },
        run: () => pickAlign('vertical', value),
    }))

    function pickAlign(axis: 'horizontal' | 'vertical', value: HorizontalAlign | VerticalAlign): void {
        const current = axis === 'horizontal' ? horizontalAlign : verticalAlign
        if (value === current) return
        // 已选中值不上报（免冗余历史步）；一次变更 = 收口一步
        write(axis === 'horizontal' ? ['align', 'horizontal'] : ['align', 'vertical'], value, true)
    }

    const setRoot = useCallback(
        (el: HTMLDivElement | null): void => {
            rootRef?.(el)
        },
        [rootRef],
    )

    return (
        <div
            ref={setRoot}
            className="cn-edit-toolbar"
            role="toolbar"
            aria-label="文本编辑"
            data-edit-toolbar
            style={style}
            onPointerDown={(event) => event.preventDefault()}
        >
            {/* 段 1：内容类型下拉（首段）：data-content-pill 钩子留段上，data-pill-*
                挂菜单项。触发钮自绘（当前态文字 + ▾）——stop 放行夺焦（见头注时序约束） */}
            <span className="cn-edit-toolbar__segment" role="group" aria-label="内容类型" data-content-pill>
                <DropdownMenu
                    label="内容类型"
                    items={contentTypeItems}
                    trigger={({ open, toggle, triggerRef, onKeydown }) => (
                        <Tooltip label="内容类型">
                            <button
                                ref={triggerRef}
                                type="button"
                                className="cn-edit-toolbar__item cn-edit-toolbar__menu-trigger"
                                aria-haspopup="menu"
                                aria-expanded={open}
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={toggle}
                                onKeyDown={onKeydown}
                            >
                                {modeLabel}
                                <span className="cn-edit-toolbar__caret" aria-hidden="true">▾</span>
                            </button>
                        </Tooltip>
                    )}
                />
            </span>
            {/* 段 2：字体下拉（清单注入缝，未注入退化两态；输入件 stop 放行聚焦） */}
            <span className="cn-edit-toolbar__segment">
                <Tooltip label="字体">
                    <select
                        className="cn-edit-toolbar__font"
                        data-toolbar-font
                        value={font}
                        aria-label="字体"
                        onPointerDown={(event) => event.stopPropagation()}
                        onChange={onFontChange}
                    >
                        {fontOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </Tooltip>
            </span>
            {/* 段 3：字号步进（读数恒场景像素——屏幕恒定尺寸下与属性面板、终图一致） */}
            <span className="cn-edit-toolbar__segment" role="group" aria-label="字号">
                <Tooltip label="字号减 1">
                    <button
                        type="button"
                        className="cn-edit-toolbar__mini"
                        data-toolbar-font-size-dec
                        aria-label="字号减 1"
                        onClick={() => stepSize(-1)}
                    >
                        <PanelIcon icon={Minus} size={11} />
                    </button>
                </Tooltip>
                <Tooltip label="字号（场景像素）">
                    <input
                        className="cn-edit-toolbar__size"
                        data-toolbar-font-size
                        type="number"
                        min={SIZE_MIN}
                        step={1}
                        value={sizeDraft}
                        aria-label="字号（场景像素）"
                        onPointerDown={(event) => event.stopPropagation()}
                        onChange={onSizeInput}
                        onBlur={(event) => {
                            onSizeFinish(event)
                            setSizeFocused(false)
                        }}
                        onFocus={() => setSizeFocused(true)}
                    />
                </Tooltip>
                <Tooltip label="字号加 1">
                    <button
                        type="button"
                        className="cn-edit-toolbar__mini"
                        data-toolbar-font-size-inc
                        aria-label="字号加 1"
                        onClick={() => stepSize(1)}
                    >
                        <PanelIcon icon={Plus} size={11} />
                    </button>
                </Tooltip>
            </span>
            {/* 段 4：字色拾色（输入件 stop 放行聚焦/开取色器） */}
            <span className="cn-edit-toolbar__segment">
                <Tooltip label="字色">
                    <input
                        className="cn-edit-toolbar__color"
                        data-toolbar-font-color
                        type="color"
                        value={swatchHex}
                        aria-label="字色"
                        onPointerDown={(event) => event.stopPropagation()}
                        onChange={onColorInput}
                        onBlur={onColorChange}
                    />
                </Tooltip>
            </span>
            {/* 段 5：对齐组（两下拉相邻同组；触发钮 = 当前值图标 + ▾） */}
            <span className="cn-edit-toolbar__segment cn-edit-toolbar__align-group" role="group" aria-label="对齐">
                <DropdownMenu
                    label="水平对齐"
                    items={hAlignItems}
                    trigger={({ open, toggle, triggerRef, onKeydown }) => (
                        <Tooltip label="水平对齐">
                            <button
                                ref={triggerRef}
                                type="button"
                                className="cn-edit-toolbar__item cn-edit-toolbar__icon-item cn-edit-toolbar__menu-trigger"
                                data-toolbar-align-horizontal
                                aria-label="水平对齐"
                                aria-haspopup="menu"
                                aria-expanded={open}
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={toggle}
                                onKeyDown={onKeydown}
                            >
                                <PanelIcon icon={HALIGN_META[horizontalAlign].icon} size={12} />
                                <span className="cn-edit-toolbar__caret" aria-hidden="true">▾</span>
                            </button>
                        </Tooltip>
                    )}
                />
                <DropdownMenu
                    label="垂直对齐"
                    items={vAlignItems}
                    trigger={({ open, toggle, triggerRef, onKeydown }) => (
                        <Tooltip label="垂直对齐">
                            <button
                                ref={triggerRef}
                                type="button"
                                className="cn-edit-toolbar__item cn-edit-toolbar__icon-item cn-edit-toolbar__menu-trigger"
                                data-toolbar-align-vertical
                                aria-label="垂直对齐"
                                aria-haspopup="menu"
                                aria-expanded={open}
                                onPointerDown={(event) => event.stopPropagation()}
                                onClick={toggle}
                                onKeyDown={onKeydown}
                            >
                                <PanelIcon icon={VALIGN_META[verticalAlign].icon} size={12} />
                                <span className="cn-edit-toolbar__caret" aria-hidden="true">▾</span>
                            </button>
                        </Tooltip>
                    )}
                />
            </span>
            {/* 段 6：自动换行开关（纯按钮：根拦 pointerdown 不夺焦，aria-pressed 保留） */}
            <span className="cn-edit-toolbar__segment">
                <Tooltip label="自动换行">
                    <button
                        type="button"
                        className={`cn-edit-toolbar__item cn-edit-toolbar__icon-item${autowrap ? ' cn-edit-toolbar__item--active' : ''}`}
                        aria-pressed={autowrap}
                        data-toolbar-autowrap
                        aria-label="自动换行"
                        onClick={() => write(['autowrap'], !autowrap, true)}
                    >
                        <PanelIcon icon={TextWrap} size={12} />
                    </button>
                </Tooltip>
            </span>
        </div>
    )
}

/** 引用的展示名：内联数据走语义描述，URL/路径取尾段（避免长串撑爆工具条） */
function describeRef(fontRef: string): string {
    if (fontRef.startsWith('data:')) return '自定义字体（内联）'
    const tail = fontRef.split('/').pop()
    return tail ? tail : fontRef
}
