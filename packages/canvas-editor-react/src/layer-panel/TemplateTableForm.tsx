/**
 * <TemplateTableForm>：模板行路径表单（vue 包 layer-panel/TemplateTableForm.vue
 * 同源镜像）——面板「＋」菜单 keepsOpen 交换与工具栏弹层共用，宿主零抄写。
 *
 * 契约面：组件只管表单体验（点选器 + 确认门），落不落层归宿主——选中数组后
 * 确认回调 `onConfirm(rowsPath)`，取消钮回调 `onCancel`（零副作用，武装与否是
 * 宿主的裁决）。表单由宿主按需挂载（条件渲染）——组件实例随收即弃，点选值天然
 * 不跨开合残留。
 *
 * rowsPath 点选器：rowsPath mode 级联点选器（shared ExpressionPathPicker）——
 * 恒根起点剪枝候选、确认禁用至选中数组（点选只产合法行数组路径）；候选 =
 * rowsPathPickerSource 剪枝源。schema 缺席（D1）：菜单门态承担不可发起（模板表
 * 菜单项置灰），组件面兜底 = 点选器无菜单钮 + 确认恒禁用的死端，不误武装。
 * data-template-rows-path / data-template-confirm / data-template-cancel 目验钩子
 * 沿 vue 版位。
 */
import { useMemo, useState, type ReactNode } from 'react'

import type { EditorSession } from '@hankchen/canvas-editor'

import { useDataSourceSchema } from '../shared/useDataSourceSchema'
import { ExpressionPathPicker } from '../shared/ExpressionPathPicker'
import { rowsPathPickerSource } from '../shared/rowsPathPickerSource'

export interface TemplateTableFormProps {
    editor: EditorSession
    /** 确认（选中数组才可达）：载荷 = 所选行数组路径，武装与否归宿主 */
    onConfirm: (rowsPath: string) => void
    /** 取消：零副作用（草稿/错误态随实例收挂即弃） */
    onCancel: () => void
}

export function TemplateTableForm({ editor, onConfirm, onCancel }: TemplateTableFormProps): ReactNode {
    // ---- 表单态（实例私有，宿主条件渲染收挂即重置） ----

    /** 点选值（'' = 未选）：确认钮禁用至选中数组（D3） */
    const [pickedPath, setPickedPath] = useState('')

    /** 确认（选中数组才可达）：载荷 = 所选行数组路径，武装与否归宿主 */
    function submit(): void {
        if (pickedPath === '') return
        onConfirm(pickedPath)
    }

    // ---- rowsPath 点选器候选源（恒根起点直连，D3/D7） ----

    /** schema 声明切片桥（shared 域）：候选源的唯一来源 */
    const dataSourceSchema = useDataSourceSchema(editor)
    const pickerSource = useMemo(() => rowsPathPickerSource(dataSourceSchema), [dataSourceSchema])

    return (
        <div>
            <p className="px-2 pt-1 text-[11px] leading-4 text-cn-muted">模板行按取行路径展开成表</p>
            {/* rowsPath mode 级联点选器：恒根起点剪枝候选，数组终点点选即落值；
                data-template-rows-path 目验钩子沿旧输入框位（vue 版经 attrs
                fallthrough 落点选器根盒，React 收口到本包装盒——同位可查询） */}
            <div data-template-rows-path="" className="mx-1 my-1">
                <ExpressionPathPicker
                    modelValue={pickedPath}
                    onPick={setPickedPath}
                    mode="rowsPath"
                    source={pickerSource}
                    ariaLabel="取行路径"
                    placeholder="未选择行路径"
                />
            </div>
            <div className="flex gap-1 p-1">
                <button
                    type="button"
                    data-template-confirm=""
                    disabled={pickedPath === ''}
                    className="flex-1 rounded bg-cn-accent/20 px-2 py-1 text-[12px] text-cn-accent hover:bg-cn-accent/30 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-cn-accent/20"
                    onClick={submit}
                >
                    创建
                </button>
                <button
                    type="button"
                    data-template-cancel=""
                    className="flex-1 rounded px-2 py-1 text-[12px] text-cn-muted hover:text-cn-fg"
                    onClick={onCancel}
                >
                    取消
                </button>
            </div>
        </div>
    )
}
