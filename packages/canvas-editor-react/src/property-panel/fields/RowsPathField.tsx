/**
 * RowsPathField：取行路径控件（rowsPath；vue 包 fields/RowsPathField.vue 同源
 * 镜像）——模板表 rowsPath 字段的换装控件，rowsPath mode 级联点选器（数组终
 * 点，spec D3）。
 *
 * - 纯点选不设手输缝：候选源 = 面板 rowsPathSource（起点三分流 + 剪枝枚举
 *   件），点选数组终点 input+change 双上抛走既有 updateSpec 管线（spec D7 结
 *   构语义透传，面板 commit 合步 = 一步历史）。
 * - 门态（spec D1）：source null（未绑声明/判别降级）= 选择器无菜单钮只读回
 *   显；弱提示行（缺席原因 + 绑定去向）归 PropertyField 的 bindingGateHint 同
 *   缝，本控件不重复呈现。
 * - 漂移（spec D2）：面板按已提交值判定，红描边经 PropertyField 的
 *   cn-field--invalid 落只读展示框——菜单不受影响照常可开可重选。
 */
import type { ReactNode } from 'react'

import { ExpressionPathPicker } from '../../shared/ExpressionPathPicker'
import type { FieldControlProps } from '../controls'

export function RowsPathField({ field, modelValue, className, source, disabled, onInput, onChange }: FieldControlProps): ReactNode {
    /** 点选提交：input+change 双上抛（与手工提交同路的 live/收口语义归面板 commit 合步） */
    function onPick(path: string): void {
        onInput(path)
        onChange(path)
    }

    return (
        <ExpressionPathPicker
            className={className}
            mode="rowsPath"
            modelValue={typeof modelValue === 'string' ? modelValue : ''}
            source={source ?? null}
            disabled={disabled}
            ariaLabel={field.label}
            placeholder="未选择行路径"
            onPick={onPick}
        />
    )
}
