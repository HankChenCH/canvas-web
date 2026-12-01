/**
 * ResourceValueField：资源内容字段控件（resourceValue；vue 包
 * fields/ResourceValueField.vue 同源镜像）——二维码内容字段的换装控件，
 * `{{}}` 拆装壳 + 级联路径选择器。
 *
 * - 表达式态：壳用拆装纯函数（resourceTemplate，判定与内核资源单值门同域）在
 *   `{{path}}` ⇄ `path` 间拆装——选择器只见裸点路径，点选提交经包壳上抛
 *   input+change（模板原文 `{{path}}`），面板既有 commit → updateDataExpression
 *   管线零改动。存量违例（旧拼接/函数/静态现态切换来的字面）拆不动 → 原文原
 *   样透传选择器只读回显（诊断红边 + 提示归 PropertyField 的 resource 门），
 *   菜单在场（source 非空）= 点选即整值替换的修复通道。
 * - 静态态：退化 TextField（字面内容，与既有 QR 静态编辑同语义；无上传/无选
 *   择器）。
 */
import type { ReactNode } from 'react'

import { ExpressionPathPicker } from '../../shared/ExpressionPathPicker'
import { attachResourceTemplate, stripResourceTemplate } from '../../shared/resourceTemplate'
import type { FieldControlProps } from '../controls'
import { TextField } from './TextField'

export function ResourceValueField({ field, modelValue, className, dataMode, source, disabled, onInput, onChange }: FieldControlProps): ReactNode {
    const template = typeof modelValue === 'string' ? modelValue : null
    const isExpression = dataMode === 'expression'

    /** 表达式态选择器的展示值：拆得出裸路径即选择器面；违例原文只读回显 */
    const pickerValue = (() => {
        if (!isExpression || template === null) return ''
        return stripResourceTemplate(template) ?? template
    })()

    /**
     * 选择器点选 → 包壳提交（模板原文走既有 commit 管线，一步历史）。input+
     * change 双上抛——与手工输入同路的 live/收口语义归面板 commit 合步。
     */
    function onPick(path: string): void {
        const packaged = attachResourceTemplate(path)
        onInput(packaged)
        onChange(packaged)
    }

    if (isExpression) {
        return (
            <ExpressionPathPicker
                className={className}
                modelValue={pickerValue}
                source={source ?? null}
                disabled={disabled}
                ariaLabel={field.label}
                placeholder="未选择字段"
                onPick={onPick}
            />
        )
    }
    return (
        <TextField
            field={field}
            className={className}
            modelValue={template ?? ''}
            disabled={disabled}
            onInput={onInput}
            onChange={onChange}
            onSubCommit={() => undefined}
        />
    )
}
