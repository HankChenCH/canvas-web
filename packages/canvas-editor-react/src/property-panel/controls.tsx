/**
 * 控件注册表（vue 包 property-panel/controls.ts 同源镜像）：FieldControl → 组件。
 * 模块级纯常量；PropertyField 动态分发消费。React 无 markRaw 对位——组件引用
 * 不进任何响应式系统，直接注册。
 *
 * 两条特殊路由（layer-panel-ux 工票 03）：
 * - pair（两列语义行）仍经本表由 PropertyField 分发，但消费面板下发的
 *   displays（禁用态替代显示）并把子字段提交经 onSubCommit 上抛；
 * - anchor（锚点折叠区）是块级字段，不走 PropertyField 的 label+control
 *   行布局——PropertyPanel 按 control === 'anchor' 路径直接渲染本表条目。
 *
 * 控件统一 props 面（vue 版 SFC 各自声明 props 的对位；控件按需消费字段，
 * PropertyField 统一下发——与 vue 模板对所有控件统一绑事件同构）。事件契约
 * 对齐 vue 版 emits：onInput 实时（合步）、onChange 收口（一步历史）、
 * onSubCommit = pair 子字段提交（含目标 FieldDef 与 final 标记）。
 */
import type { ComponentType, Ref } from 'react'

import type { ResourceStatus } from '@hankchen/canvas-editor'

import type { FieldControl, FieldDef, FieldDisplay } from './fieldSchema'
import type { CompletionSource } from '../shared/completion'
import { AlignField } from './fields/AlignField'
import { AnchorDisclosureField } from './fields/AnchorDisclosureField'
import { BooleanField } from './fields/BooleanField'
import { BorderField } from './fields/BorderField'
import { FontField } from './fields/FontField'
import { ColorField } from './fields/ColorField'
import { ImageSrcField } from './fields/ImageSrcField'
import { NumberField } from './fields/NumberField'
import { PaddingField } from './fields/PaddingField'
import { PairField } from './fields/PairField'
import { ResourceValueField } from './fields/ResourceValueField'
import { RowsPathField } from './fields/RowsPathField'
import { SelectField } from './fields/SelectField'
import { TextField } from './fields/TextField'
import { TextareaField } from './fields/TextareaField'

export interface FieldControlProps {
    field: FieldDef
    /** 字段当前值（面板已用 readField 解析，ok:false 的字段不会渲染到这） */
    modelValue: unknown
    /**
     * 行内布局与状态类（PropertyField 下发）：col-span-2（数据字段上下布局）、
     * cn-field--expression/invalid（表达式态/诊断红边）——落控件根（vue 版
     * attrs fallthrough 的显式对位）
     */
    className?: string
    /** 会话内容锁定面（edit-overlay-toolbar 工单 02）：锁定下不可编辑 */
    disabled?: boolean
    /** 实时提交（input，面板按 mergeKey 合步） */
    onInput: (value: unknown) => void
    /** 收口提交（change/blur，一步历史） */
    onChange: (value: unknown) => void
    /** pair 子字段提交转发（面板按子字段绝对键走既有 commit 管线） */
    onSubCommit: (field: FieldDef, value: unknown, final: boolean) => void
    /** 数据字段取值方式（imageSrc/resourceValue 消费：表达式态走选择器） */
    dataMode?: 'static' | 'expression'
    /** 候选源（resource/rowsPath 选择器面）；null = 未绑声明，只读回显 */
    source?: CompletionSource | null
    /** 字段值的物化态（imageSrc 缩略图角标，与画布失败标识同源） */
    resourceStatus?: ResourceStatus
    /** pair 子字段的禁用态替代显示（键 = 子字段绝对键） */
    displays?: Record<string, FieldDisplay>
    /** 锚点折叠区开合（anchor 块级字段；store ui 分支投影） */
    expanded?: boolean
    /** 锚点折叠区开合切换上报 */
    onToggle?: () => void
    /**
     * 控件根输入元素暴露（textarea 控件消费——表达式补全接线与诊断点击定位；
     * 其余控件不消费）
     */
    controlRef?: Ref<HTMLTextAreaElement | HTMLInputElement | null>
}

export type FieldControlComponent = ComponentType<FieldControlProps>

export const controlRegistry: Record<FieldControl, FieldControlComponent> = {
    number: NumberField,
    text: TextField,
    textarea: TextareaField,
    color: ColorField,
    select: SelectField,
    boolean: BooleanField,
    pair: PairField,
    anchor: AnchorDisclosureField,
    align: AlignField,
    padding: PaddingField,
    border: BorderField,
    font: FontField,
    imageSrc: ImageSrcField,
    resourceValue: ResourceValueField,
    rowsPath: RowsPathField,
}
