/**
 * 表达式语法诊断提示（vue 包 shared/useExpressionDiagnostics 同源镜像）。
 *
 * shared 域切片：属性面板（PropertyField）与画布文本编辑（TextEditingOverlay，
 * 工票 fee5）两域共用——域间禁横引，跨域消费收口 shared。
 *
 * 两半：
 * - 消息面：kind → 中文短语映射 + 汇总文案（多处取首条带计数）。措辞对齐权威端
 *   php-canvas-next `InterpolationEvaluator` 的消息面（spec §5.2「code + 关键
 *   上下文」）；UI 字面归绑定层，内核只出结构（kind/at），无 DOM 无字面。
 * - hook：绑宿主 input/textarea（原生 addEventListener），供**非受控**宿主
 *   （画布编辑 textarea 的值不在 React 态）同步诊断；input/compositionend
 *   每键程同步重算（扫描纯函数便宜，家法即同步零防抖）；IME 守卫在入口最前沿
 *   （合成期不重算，compositionend 落定后刷新）。程序化写值（初值注入不走
 *   input 事件）由调用方在写值后显式 refresh()——不猜宿主注入时序。面板侧不
 *   消费 hook——props.value 经实时 commit 已是最新文本，渲染期直算即可
 *   （属性面板域工票 af5f 的消费面只有消息面两函数）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import {
    expressionDiagnostics,
    type ExpressionFragmentDiagnostic,
    type ExpressionFragmentErrorKind,
} from '@hankchen/canvas-editor'

/** kind → 中文短语（对齐权威端消息措辞；缺左括号从「括号不平衡」单列便于提示；
 *  resource_* = 资源单值门子类（ADR 0020）——呈现面已改走 resourceDiagnosticHint
 *  动作指引（见下），此处保留全 kind 映射仅供扫描面汇总与完备性） */
const DIAGNOSTIC_MESSAGES: Record<ExpressionFragmentErrorKind, string> = {
    empty_fragment: '空的表达式片段',
    invalid_path: '非法路径',
    missing_open_paren: '缺少左括号 (',
    unbalanced_paren: '括号不平衡（缺少右括号）',
    unterminated_string: '字符串字面量未闭合',
    empty_arg_slot: '存在空的参数位',
    bad_arg_syntax: '调用实参语法错误',
    trailing_after_call: '调用后有多余内容',
    first_arg_not_path: '首参必须为路径',
    invalid_path_arg: '路径实参不合法',
    resource_not_single_ref: '资源内容必须是单个字段路径，不支持拼接文字',
    resource_function_call: '资源内容不支持函数调用',
}

/** 诊断汇总文案：多处取首条 kind 带计数；无诊断返回空串 */
export function expressionDiagnosticHint(diagnostics: readonly ExpressionFragmentDiagnostic[]): string {
    const first = diagnostics[0]
    if (first === undefined) return ''
    const reason = DIAGNOSTIC_MESSAGES[first.kind]
    const total = diagnostics.length
    return total > 1 ? `${total} 处表达式语法错误：${reason}` : `表达式语法错误：${reason}`
}

/**
 * 资源字段绑定门引导（resource-expression-single-ref 呈现面）：资源字段表达式态
 * 未注入数据源声明 → 选择器无菜单（引用以声明为门）——弱提示行说明缺席原因。
 */
export const RESOURCE_BINDING_HINT = '绑定数据源后可选择字段'

/**
 * 资源单值门的提示文案（ADR 0020 呈现面）：门是内容引用约束，不是语法错——
 * 不走「表达式语法错误」框架，按修复通道在场与否给动作指引（菜单点选是资源面
 * 唯一写入口）；违例 kind（拼接/函数/字面残留）只进诊断面，呈现统一按通道分流。
 */
export function resourceDiagnosticHint(hasSource: boolean): string {
    return hasSource
        ? '资源内容需为单个字段引用，点击右侧按钮选择数据字段'
        : '当前内容不是字段引用，绑定数据源后可选择字段'
}

/** React hook 的宿主元素接绑形态（vue 版 target Ref 的对位）：回调 ref 直连 */
export type ExpressionInputRef = (node: HTMLTextAreaElement | HTMLInputElement | null) => void

export function useExpressionDiagnostics(options: {
    /** 表达式态开关（静态态恒空）；每次渲染以最新闭包读数（latest-props ref） */
    enabled: () => boolean
    /** 诊断值的外部读数（宿主把 value 写进来，如非受控宿主的程序化同步面） */
    getValue?: () => string
}): {
    /** 全部片段结构错诊断（模板坐标）；关闭态恒空 */
    diagnostics: readonly ExpressionFragmentDiagnostic[]
    /** 程序化写值后的显式同步（初值注入等不走 input 事件的路径调用） */
    refresh: () => void
    /** 宿主输入元素回调 ref（控件 ref 直接连线；换绑/卸绑经同一入口） */
    targetRef: ExpressionInputRef
} {
    const [value, setValue] = useState('')
    const elRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null)
    const optionsRef = useRef(options)
    optionsRef.current = options

    const refresh = useCallback((): void => {
        const el = elRef.current
        if (el !== null) setValue(el.value)
    }, [])

    useEffect(() => {
        function onInput(event: Event): void {
            if ((event as InputEvent).isComposing) return // IME 守卫：合成期不重算
            refresh()
        }
        const el = elRef.current
        if (el !== null) {
            el.addEventListener('input', onInput)
            el.addEventListener('compositionend', refresh)
            refresh()
            return () => {
                el.removeEventListener('input', onInput)
                el.removeEventListener('compositionend', refresh)
            }
        }
        return undefined
        // 换绑收口：ref 回调挂载不触发组件重渲染（React 19 只改 ref 回调的
        // cleanup 返回形态），重挂依赖宿主的渲染驱动——宿主条件渲染 textarea 的
        // 同一次渲染既挂 ref 又跑本无依赖 effect，监听随元素在场收口；挂上后
        // 不重挂（处理器读 elRef 现值，无过期闭包）
    })

    // enabled 关闭即清值（诊断恒空）
    useEffect(() => {
        if (!options.enabled()) setValue('')
    })

    const targetRef = useCallback<ExpressionInputRef>((node) => {
        elRef.current = node
    }, [])

    // 外部读数面优先（宿主程序化同步），回落 hook 内监听累积值
    const source = options.getValue !== undefined ? options.getValue() : value
    const diagnostics = options.enabled() ? expressionDiagnostics(source) : []
    return { diagnostics, refresh, targetRef }
}
