/**
 * PropertyField：单字段的动态分发器（vue 包 PropertyField.vue 同源镜像）——按
 * FieldDef.control 从注册表取组件渲染。控件的生命周期事件（实时 / 收口）原样
 * 上抛，由 PropertyPanel 统一落 commit（面板零直改）。
 *
 * 复合控件（pair，两列语义行）：面板下发的 displays（禁用态替代显示）原样转
 * 发；子字段提交经 onSubCommit 上抛（含目标 FieldDef 与 final 标记），面板按
 * 同一条 commit 管线分派。其余控件不受影响。
 *
 * 数据字段（field.data）额外渲染取值方式分段选择器（静态 | 表达式）：表达式
 * 态输入框带 cn-field--expression 视觉标识，编辑保持标记（镜像字面）。模式由
 * 面板按图层 expression 标记派生传入，本组件零本地状态；切换语义仍上抛
 * onToggleMode 归面板 toggleDataMode（管线不动）。
 *
 * 表达式路径补全：数据字段中只剩文本层（textarea 控件）在表达式态接入浮层
 * （useExpressionCompletion + ExpressionCompletionPopup）——target 取控件根元
 * 素（controlRef 下发），候选源由面板按选中路径下发（completionSource）。静态
 * 态/未注入 schema 时 enabled 恒假，事件入口全短路零补全。`{{` 自动配对独立
 * 于 schema 注入：表达式态即配对（防未闭合静默错），静态态 `{{` 是字面不配对。
 * 资源内容字段不走浮层（ADR 0020：resourceValue 控件/imageSrc 表达式态 = 级联
 * 路径选择器，候选源经 props.completion 下发进控件，纯菜单点选不设手输缝）。
 * 资源门呈现面：空串 = 切换自身制造的「未选择」态不判违例（红框保留给有内容
 * 但拆不出单引用的存量违例）；错误提示按修复通道分流（有菜单指向点选、无菜单
 * 指向绑定）；声明未注入时给绑定门弱提示行。
 *
 * 行解剖（面板布局优化，三种形态共用同一份控件分发）：
 * - pair：全宽块级（列标签 X/Y/宽/高 自描述，行级标签不复述）；
 * - 数据字段（field.data）：上下两行——第一行 = 标签（定宽列）+ 取值方式分段
 *   选择器（右端对齐），第二行 = 输入控件跨两列撑满面板宽；
 * - 其余：固定标签列（60px）+ 控件列的网格行。
 */
import { useCallback, useRef, type ReactNode } from 'react'

import {
    expressionDiagnostics,
    resourcePathDiagnostics,
    type ExpressionFragmentDiagnostic,
    type ResourceStatus,
} from '@hankchen/canvas-editor'

import { controlRegistry } from './controls'
import type { FieldDef, FieldDisplay } from './fieldSchema'
import { ValueTypeSegmented } from './fields/ValueTypeSegmented'
import { ExpressionCompletionPopup } from '../shared/ExpressionCompletionPopup'
import { useExpressionCompletion } from '../shared/useExpressionCompletion'
import { expressionDiagnosticHint, resourceDiagnosticHint, RESOURCE_BINDING_HINT } from '../shared/useExpressionDiagnostics'
import type { CompletionSource } from '../shared/completion'

export interface PropertyFieldProps {
    field: FieldDef
    /** 字段当前值（面板已用 readField 解析，ok:false 的字段不会渲染到这） */
    value: unknown
    /** 数据字段取值方式；undefined = 非 data 字段（无切换钮） */
    dataMode?: 'static' | 'expression'
    /**
     * 会话内容锁定（ADR 0019 门面）：编辑会话期 data 字段的输入控件与模式段
     * disabled——编辑框草稿是内容唯一写入门，面板只显示。undefined/false = 照
     * 常可编辑。
     */
    locked?: boolean
    /**
     * 补全候选源（面板按字段分发：data 门 textarea 字段 = 表达式源；资源字段
     * 与 rowsPath 点选器字段 = 选择器源）；null = 未注入/无接线/降级。
     */
    completion?: CompletionSource | null
    /** pair 子字段的禁用态替代显示（键 = 子字段绝对键）；其他控件不传 */
    displays?: Record<string, FieldDisplay>
    /** 行级动态可见提示（面板按 schema hint 谓词求值下发）；undefined = 无提示行 */
    hint?: string
    /** 字段值的物化态（仅 imageSrc 控件消费）；undefined = 无记录/不适用 */
    resourceStatus?: ResourceStatus
    /** rowsPath 控件的漂移态：true 时控件落 cn-field--invalid，菜单不受影响 */
    drifted?: boolean
    /** 实时提交（面板按 mergeKey 合步） */
    onInput: (value: unknown) => void
    /** 收口提交（一步历史） */
    onChange: (value: unknown) => void
    /** 取值方式切换（面板 toggleDataMode） */
    onToggleMode: () => void
    /** pair 子字段提交：面板按子字段绝对键走既有 commit 管线 */
    onSubCommit: (field: FieldDef, value: unknown, final: boolean) => void
}

export function PropertyField(props: PropertyFieldProps): ReactNode {
    const { field, value, dataMode, locked, completion, displays, hint, resourceStatus, drifted, onInput, onChange, onToggleMode, onSubCommit } = props
    const isExpression = dataMode === 'expression'

    /**
     * 补全接线门（ADR 0020 收敛后）：表达式浮层只剩文本层（textarea 数据字段）。
     * 资源内容字段已换装——QR 走 resourceValue 控件、imageSrc 表达式态走选择器；
     * rowsPath 字段亦随点选器换装退出标记门。其余字段零接线。
     */
    const wiresExpressionCompletion = field.data === true && field.control === 'textarea'

    /** rowsPath 控件判别：候选源路由 / 门态弱提示 / 漂移红边三处同源 */
    const isRowsPath = field.control === 'rowsPath'

    /** 资源内容字段（field.resource）与 rowsPath 字段：候选源下发进控件的选择器 */
    const wiresPathPicker = field.resource === true || isRowsPath

    /** 控件根元素（textarea 双形态消费；其余控件给 null 不绑） */
    const controlElRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null)
    /** 浮层根元素（量宽收口用，未挂载/不接线为 null） */
    const popupElRef = useRef<HTMLElement | null>(null)
    /** 最新 props（补全开关闭包零重绑读数） */
    const propsRef = useRef(props)
    propsRef.current = props

    const wiring = useExpressionCompletion({
        // 表达式态且声明在场才开事件入口（静态态不生效；未注入 schema = 无候选态）
        enabled: () =>
            propsRef.current.field.data === true &&
            propsRef.current.field.control === 'textarea' &&
            propsRef.current.dataMode === 'expression' &&
            propsRef.current.completion != null,
        // 配对门独立于候选源注入：表达式态即配对——未闭合 {{ 的静默错不依赖
        // schema 在场；静态态 {{ 是字面不配对
        pairing: () => propsRef.current.dataMode === 'expression' && propsRef.current.field.control === 'textarea',
        resolve: (expr) => propsRef.current.completion?.(expr) ?? null,
        popupEl: () => popupElRef.current,
    })

    /** 控件根元素接绑（textarea 经 controlRef 下发；卸绑/换绑同一入口） */
    const bindControlRef = useCallback(
        (el: HTMLTextAreaElement | HTMLInputElement | null) => {
            controlElRef.current = el
            if (propsRef.current.field.data === true && propsRef.current.field.control === 'textarea') {
                wiring.targetRef(el)
            }
        },
        [wiring.targetRef],
    )

    /**
     * 表达式语法诊断：表达式态数据字段实时标错——面板实时 commit（value 即最新
     * 文本），渲染期直算零监听。门分两支：资源类字段（field.resource 标记）走
     * 内核资源单值门 resourcePathDiagnostics（恰一闭合片段 + 裸点路径——红边落
     * 在选择器框上，点击定位随 div 根自然退化为纯展示）；文本层 textarea 走片
     * 段扫描诊断不动。
     */
    const expressionErrors: readonly ExpressionFragmentDiagnostic[] = (() => {
        if (!(field.data === true && isExpression && typeof value === 'string')) return []
        if (field.resource === true) {
            // 空串 = 切表达式动作自身制造的「未选择」态（占位文案已表达），不判
            // 违例：红框保留给「有内容但拆不出单引用」
            return value === '' ? [] : resourcePathDiagnostics(value)
        }
        return wiresExpressionCompletion ? expressionDiagnostics(value) : []
    })()

    /**
     * 错误提示：文本字段走「语法错误」框架；资源字段不走——门是内容引用约束
     * 不是语法错，按修复通道在场与否给动作指引（kind 只进诊断面，呈现统一分
     * 流），无菜单（未注入声明）时指向绑定。
     */
    const expressionErrorHint = (() => {
        if (expressionErrors.length === 0) return ''
        if (field.resource === true) return resourceDiagnosticHint(completion != null)
        return expressionDiagnosticHint(expressionErrors)
    })()

    /**
     * 绑定门引导：未注入声明 → 选择器无菜单（引用以声明为门）——弱提示行说明
     * 缺席原因；违例在场时错误提示行已含同款指引，互斥不重复。
     */
    const bindingGateHint = (() => {
        const gated = field.resource === true ? isExpression : isRowsPath
        return gated && completion == null && expressionErrors.length === 0 ? RESOURCE_BINDING_HINT : ''
    })()

    /**
     * 控件红描边（spec D2 漂移呈现）：数据字段表达式态走诊断（expressionErrors），
     * rowsPath 控件走面板漂移判定（drifted）——标红不锁菜单。
     */
    const controlInvalid = expressionErrors.length > 0 || (isRowsPath && drifted === true)

    /** 点击定位的可用面：textarea 控件根是可 selection 的输入元素；选择器根是
     *  div（选区无从落），提示行退化为纯展示 */
    const diagnosticLocatable = field.control === 'textarea'

    /** 点击提示：聚焦控件并选中出错子范围（value 即模板串，at 模板坐标可直接落 selection） */
    function locateFirstError(): void {
        const first = expressionErrors[0]
        const el = controlElRef.current
        if (first === undefined || el === null || !(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return
        el.focus()
        el.setSelectionRange(first.at.start, first.at.end)
    }

    /**
     * 行根布局类（见文件头「行解剖」）：pair = 全宽块级；其余 = 固定标签列网格。
     * 数据字段的上下两行由同一网格承载。
     */
    const rowClass =
        field.control === 'pair'
            ? 'cn-prop-field block'
            : 'cn-prop-field grid grid-cols-[60px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5'

    /** 数据字段的输入控件跨标签列 + 控件列（上下布局的第二行） */
    const controlClass = field.data === true ? 'col-span-2' : ''

    return (
        <>
            {/* pair/imageSrc 行根用 div（vue 版同款整改）：pair 列各有 label，嵌套
                 label 非法；imageSrc 行内多交互元素，label 激活转发会误弹文件选择。
                 其余单控件行保持 label 包裹的点击聚焦行为 */}
            {field.control === 'pair' || field.control === 'imageSrc' ? (
                <div className={rowClass}>
                    <FieldRowInner
                        {...{ field, value, dataMode, locked, completion, displays, resourceStatus, drifted, onInput, onChange, onToggleMode, onSubCommit }}
                        isExpression={isExpression}
                        wiresPathPicker={wiresPathPicker}
                        controlInvalid={controlInvalid}
                        controlClass={controlClass}
                        controlRef={bindControlRef}
                    />
                    <HintRows {...{ hint, expressionErrorHint, bindingGateHint, diagnosticLocatable, locateFirstError }} />
                </div>
            ) : (
                <label className={rowClass}>
                    <FieldRowInner
                        {...{ field, value, dataMode, locked, completion, displays, resourceStatus, drifted, onInput, onChange, onToggleMode, onSubCommit }}
                        isExpression={isExpression}
                        wiresPathPicker={wiresPathPicker}
                        controlInvalid={controlInvalid}
                        controlClass={controlClass}
                        controlRef={bindControlRef}
                    />
                    <HintRows {...{ hint, expressionErrorHint, bindingGateHint, diagnosticLocatable, locateFirstError }} />
                </label>
            )}
            {/* 补全浮层：portal 到 body，仅表达式门字段渲染 */}
            {wiresExpressionCompletion && (
                <ExpressionCompletionPopup state={wiring.popup} onSelect={wiring.accept} rootRef={(el) => (popupElRef.current = el)} />
            )}
        </>
    )
}

/** 行内主体（标签 + 模式段 + 控件列）：label/div 两种行根共用一份分发 */
function FieldRowInner({
    field,
    value,
    dataMode,
    locked,
    completion,
    displays,
    resourceStatus,
    onInput,
    onChange,
    onToggleMode,
    onSubCommit,
    isExpression,
    wiresPathPicker,
    controlInvalid,
    controlClass,
    controlRef,
}: Omit<PropertyFieldProps, 'drifted'> & {
    isExpression: boolean
    wiresPathPicker: boolean
    controlInvalid: boolean
    controlClass: string
    controlRef: (el: HTMLTextAreaElement | HTMLInputElement | null) => void
}): ReactNode {
    const Control = controlRegistry[field.control]
    return (
        <>
            {/* pair 列自描述（X/Y/宽/高），行级标签不复述（消除「尺寸 尺寸」双 label）；
                数据字段行标签占 r1c1，取值方式分段占 r1c2（右端对齐） */}
            {field.control !== 'pair' && (
                <span className="cn-prop-field__label shrink-0 select-none truncate text-[11px] leading-none text-cn-muted" title={field.title}>
                    {field.label}
                </span>
            )}
            {/* 数据字段取值方式分段选择器：目标态由组件守卫（当前段零事件），切换
                语义归面板 toggleDataMode。锁定期 disabled——模式切换唯一入口归画布 pill */}
            {field.data === true && (
                <span className="justify-self-end">
                    <ValueTypeSegmented mode={dataMode ?? 'static'} disabled={locked} onChange={() => onToggleMode()} />
                </span>
            )}
            {/* 宽度由各控件自持：输入类自带 flex-1 撑满列，定宽类（开关）落在控件
                列左缘与填充类同线；数据字段控件 col-span-2 成上下布局的输入行 */}
            <Control
                className={`cn-prop-field__control ${controlClass}${isExpression ? ' cn-field--expression' : ''}${controlInvalid ? ' cn-field--invalid' : ''}`}
                field={field}
                modelValue={value}
                disabled={locked}
                displays={field.control === 'pair' ? displays : undefined}
                dataMode={field.control === 'imageSrc' || field.control === 'resourceValue' ? dataMode : undefined}
                source={wiresPathPicker ? (completion ?? null) : undefined}
                resourceStatus={field.control === 'imageSrc' ? resourceStatus : undefined}
                controlRef={controlRef}
                onInput={onInput}
                onChange={onChange}
                onSubCommit={onSubCommit}
            />
        </>
    )
}

/** 行级提示行组（弱提示 / 语法错误行 / 绑定门引导）：互斥在场时不冲突 */
function HintRows({
    hint,
    expressionErrorHint,
    bindingGateHint,
    diagnosticLocatable,
    locateFirstError,
}: {
    hint?: string
    expressionErrorHint: string
    bindingGateHint: string
    diagnosticLocatable: boolean
    locateFirstError: () => void
}): ReactNode {
    return (
        <>
            {/* 行级动态可见提示（placeholder-padding-hint）：跨两列落控件行下方 */}
            {hint !== undefined && <span className="cn-prop-field__hint col-span-2 block text-[11px] leading-4 text-cn-muted">{hint}</span>}
            {/* 表达式语法错误提示：诊断在场即红边，提示行可点击——聚焦控件并选中
                出错子范围；与弱提示行互斥在场时不冲突（错误行在其后，danger 色） */}
            {expressionErrorHint !== '' && (
                <span
                    className={`cn-prop-field__hint cn-prop-field__hint--error col-span-2 block text-[11px] leading-4 text-cn-danger${diagnosticLocatable ? ' cursor-pointer' : ''}`}
                    title={diagnosticLocatable ? '点击选中出错片段' : undefined}
                    onClick={locateFirstError}
                >
                    {expressionErrorHint}
                </span>
            )}
            {/* 绑定门引导：声明未注入时选择器无菜单——弱提示说明缺席原因与去向 */}
            {bindingGateHint !== '' && (
                <span className="cn-prop-field__hint col-span-2 block text-[11px] leading-4 text-cn-muted">{bindingGateHint}</span>
            )}
        </>
    )
}
