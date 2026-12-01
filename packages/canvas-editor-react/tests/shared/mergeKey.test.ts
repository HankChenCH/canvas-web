/**
 * 图层字段权威写 mergeKey 约定（属性面板 ∩ 编辑浮层工具条两域共用）：
 * `sel:<路径点分>:<字段键点分>`——格式必须逐字节一致（双入口同键合并一步历史
 * 的根基），期望值为手拼字面串。
 */
import { describe, expect, it } from 'vitest'

import { selectionFieldMergeKey } from '../../src/shared/mergeKey'

describe('selectionFieldMergeKey', () => {
    it('根层字段：sel:layers.0:shape.width', () => {
        expect(selectionFieldMergeKey(['layers', 0], ['shape', 'width'])).toBe('sel:layers.0:shape.width')
    })

    it('嵌套层（模板格内容）与数据表达式键', () => {
        expect(
            selectionFieldMergeKey(['layers', 1, 'template', 'cells', 0, 'content'], ['data', 'expression']),
        ).toBe('sel:layers.1.template.cells.0.content:data.expression')
    })

    it('单段字段键与深层字段键（同一条拼串规则）', () => {
        expect(selectionFieldMergeKey(['layers', 2], ['text'])).toBe('sel:layers.2:text')
        expect(selectionFieldMergeKey(['layers', 0, 'rows', 3, 'cells', 1], ['shape', 'autoHeight'])).toBe(
            'sel:layers.0.rows.3.cells.1:shape.autoHeight',
        )
    })
})
