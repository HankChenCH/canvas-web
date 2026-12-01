// @vitest-environment jsdom
/**
 * usePropertyPanel（面板订阅为 useSyncExternalStore 切片，spec 测试决策 seam 3）：
 * 切片同步 / 提交管线（分派 updateSpec/updateData/updateDataExpression/
 * updateCanvasProp + mergeKey 合步）/ toggleDataMode 路由 / rowsPath 源与漂移 /
 * 会话内容独占。vue 版同套用例的 React 接线形态（renderHook + act；ComputedRef
 * 读数 → 快照直读；effectScope.stop → unmount 退订）。
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EditorSession, createTemplateTable, resolveLayer, type Canvas, type FrameScheduler, type Layer } from '@hankchen/canvas-editor'

import { cellLayer, rowTemplateLayer, tableLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

import { CANVAS_FIELD_SECTIONS } from '../../src/property-panel/fieldSchema'
import { usePropertyPanel } from '../../src/property-panel/usePropertyPanel'
import type { FieldDef } from '../../src/property-panel/fieldSchema'

afterEach(cleanup)

/** 同步手动调度器：测试里不真正驱动重绘，只让会话可构造 */
const nullScheduler: FrameScheduler = () => () => {}

const makeTextLayer = (overrides: Record<string, unknown> = {}): Layer =>
    textLayer({ priority: 10, text: '甲', ...overrides }) as Layer

function makeEditor(layers: Canvas['layers']): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return editor
}

function bind(editor: EditorSession) {
    return renderHook(() => usePropertyPanel(editor))
}

const X_FIELD: FieldDef = { key: ['position', 'x'], label: 'X', control: 'number', integer: true }
const TEXT_FIELD: FieldDef = { key: ['text'], label: '内容', control: 'textarea', data: true }

describe('usePropertyPanel（面板订阅为 store 切片）', () => {
    it('未打开文档：目标为空、字段组为空', () => {
        const editor = new EditorSession({ scheduleFrame: nullScheduler })
        const { result } = bind(editor)
        expect(result.current.canvas).toBeNull()
        expect(result.current.layer).toBeNull()
        expect(result.current.sections).toEqual([])
    })

    it('未选中图层：画布级目标（宽/高字段组），layer 为 null', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        expect(result.current.selection).toBeNull()
        expect(result.current.layer).toBeNull()
        expect(result.current.sections).toEqual(CANVAS_FIELD_SECTIONS)
        expect(result.current.canvas?.width).toBe(800)
    })

    it('选中图层：layer 即路径处领域对象（引用等），字段组按 type/角色过滤', () => {
        const editor = makeEditor([makeTextLayer(), makeTextLayer({ text: '乙' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 1])
        })
        expect(result.current.selection).toEqual(['layers', 1])
                const docNow = editor.store.doc
        if (docNow === null) throw new Error('文档应已打开')
        expect(result.current.layer).toBe(resolveLayer(docNow, ['layers', 1]))
        const keys = result.current.sections.flatMap((s) => s.fields.map((f) => f.key.join('.')))
        expect(keys).toContain('text')
        expect(keys).not.toContain('src')
    })

    it('选中层自身变更：切片引用更新，字段读数联动', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        const before = result.current.layer
        act(() => {
            editor.updateSpec(['layers', 0], ['position', 'x'], 55)
        })
        const after = result.current.layer
        expect(after).not.toBe(before)
        expect(after?.position.x).toBe(55)
    })

    it('openDocument 换文档重置：selection 镜像随 doc 通知重读（useSelection 同门）', () => {
        // 两文档同层数：内核重置 selection 后镜像不重读，就会把旧路径解到
        // 新文档同下标的层上——面板给已不被选中的层继续显示表单
        const editor = makeEditor([makeTextLayer(), makeTextLayer({ text: '乙' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 1])
        })
        expect(result.current.selection).toEqual(['layers', 1])

        act(() => {
            editor.openDocument({ width: 400, height: 300, background: null, layers: [makeTextLayer(), makeTextLayer({ text: '新乙' })] })
        })
        expect(result.current.selection).toBeNull()
        expect(result.current.layer).toBeNull()
    })
})

describe('commit：面板唯一提交口（分派 updateSpec/updateData/updateCanvasProp）', () => {
    it('spec 字段：写入选中层，final 提交为一步历史', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.commit(X_FIELD, 42, true)
        })

        expect(editor.store.doc?.layers[0]?.position.x).toBe(42)
        expect(editor.store.history).toHaveLength(1)
    })

    it('连续 live 提交按字段 mergeKey 合并为一步，final 收口后另起新步', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.commit(X_FIELD, 10, false)
            result.current.commit(X_FIELD, 20, false)
        })
        expect(editor.store.history).toHaveLength(1)
        act(() => {
            result.current.commit(X_FIELD, 30, true) // final：值再变 → 收口
        })
        expect(editor.store.history).toHaveLength(1)

        act(() => {
            result.current.commit(X_FIELD, 40, false) // 收口后的新会话 → 新步
        })
        expect(editor.store.history).toHaveLength(2)
        expect(editor.store.doc?.layers[0]?.position.x).toBe(40)
    })

    it('data 字段走 updateData 分派（TextLayer → text）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.commit(TEXT_FIELD, '新文案', true)
        })

        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.text).toBe('新文案')
        expect(editor.store.history).toHaveLength(1)
    })

    it('标记文本 commit 走 updateDataExpression：编辑镜像字面保持标记（表达式态管线）', () => {
        const expression = '订单 {{orderNo}} · 共 {{$count}} 件'
        const editor = makeEditor([makeTextLayer({ text: expression, expression })])
        const updateData = vi.spyOn(editor, 'updateData')
        const updateDataExpression = vi.spyOn(editor, 'updateDataExpression')
        const updateSpec = vi.spyOn(editor, 'updateSpec')
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.commit(TEXT_FIELD, '订单 {{orderNo}}', true)
        })

        expect(updateDataExpression).toHaveBeenCalledTimes(1)
        expect(updateDataExpression).toHaveBeenCalledWith(['layers', 0], '订单 {{orderNo}}', {
            mergeKey: 'sel:layers.0:data.expression',
        })
        expect(updateData).not.toHaveBeenCalled()
        expect(updateSpec).not.toHaveBeenCalled()
        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.text).toBe('订单 {{orderNo}}')
        expect(layer?.type === 'TextLayer' && layer.expression).toBe('订单 {{orderNo}}')
    })

    it('未标记文本 commit 仍走 updateData：字面写解除标记语义不回归（静态态管线）', () => {
        const editor = makeEditor([makeTextLayer()])
        const updateData = vi.spyOn(editor, 'updateData')
        const updateDataExpression = vi.spyOn(editor, 'updateDataExpression')
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.commit(TEXT_FIELD, '字面文案', true)
        })

        expect(updateData).toHaveBeenCalledTimes(1)
        expect(updateData).toHaveBeenCalledWith(['layers', 0], '字面文案', { mergeKey: 'sel:layers.0:text' })
        expect(updateDataExpression).not.toHaveBeenCalled()
        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.expression).toBeNull()
    })

    it('未选中时提交画布级字段（宽/高），live 合步', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        const widthField: FieldDef = { key: ['width'], label: '宽', control: 'number', integer: true }

        act(() => {
            result.current.commit(widthField, 100, false)
            result.current.commit(widthField, 200, false)
            result.current.commit(widthField, 300, true)
        })

        expect(editor.store.doc?.width).toBe(300)
        expect(editor.store.history).toHaveLength(1)
    })

    it('画布级字段只认 width/height（防御未知键）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            result.current.commit({ key: ['bogus'], label: '?', control: 'number' }, 1, true)
        })
        expect(editor.store.history).toHaveLength(0)
    })

    it('背景分量提交折算整对象一步事务：色/图互不覆盖', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        const bgColor: FieldDef = { key: ['background', 'color'], label: '背景色', control: 'color', nullable: true }
        const bgImage: FieldDef = { key: ['background', 'image'], label: '背景图', control: 'imageSrc' }

        act(() => {
            result.current.commit(bgColor, '#ffffff', true)
        })
        expect(editor.store.doc?.background).toEqual({ color: '#ffffff', image: null })

        act(() => {
            result.current.commit(bgImage, '/bg.png', true)
        })
        expect(editor.store.doc?.background).toEqual({ color: '#ffffff', image: '/bg.png' })
        expect(editor.store.history).toHaveLength(2)
    })

    it('背景分量 live 合步：同分量 mergeKey 合并，跨分量不并', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        const bgColor: FieldDef = { key: ['background', 'color'], label: '背景色', control: 'color', nullable: true }
        const bgImage: FieldDef = { key: ['background', 'image'], label: '背景图', control: 'imageSrc' }

        act(() => {
            result.current.commit(bgColor, '#ffffff', false)
            result.current.commit(bgColor, '#fefefe', true)
        })
        expect(editor.store.history).toHaveLength(1)

        act(() => {
            result.current.commit(bgImage, '/bg.png', true)
        })
        expect(editor.store.history).toHaveLength(2)
    })

    it('背景清除：nullable color 清空（null）与空串引用都归 null 分量，两分量皆空 = 整体 null', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        const bgColor: FieldDef = { key: ['background', 'color'], label: '背景色', control: 'color', nullable: true }
        const bgImage: FieldDef = { key: ['background', 'image'], label: '背景图', control: 'imageSrc' }

        act(() => {
            result.current.commit(bgColor, '#ffffff', true)
            result.current.commit(bgImage, '/bg.png', true)
            result.current.commit(bgColor, null, true)
        })
        expect(editor.store.doc?.background).toEqual({ color: null, image: '/bg.png' })

        // imageSrc 清除按钮提交空串 → 归 null 分量 → 两分量皆空 → 背景整体 null
        act(() => {
            result.current.commit(bgImage, '', true)
        })
        expect(editor.store.doc?.background).toBeNull()
        expect(editor.store.history).toHaveLength(4)
    })

    it('背景未知分量防御空转', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            result.current.commit({ key: ['background', 'bogus'], label: '?', control: 'text' }, 'x', true)
        })
        expect(editor.store.history).toHaveLength(0)
    })

    it('无文档时 commit 空转', () => {
        const editor = new EditorSession({ scheduleFrame: nullScheduler })
        const { result } = bind(editor)
        expect(() =>
            act(() => {
                result.current.commit(X_FIELD, 1, true)
            }),
        ).not.toThrow()
    })
})

describe('toggleDataMode：数据字段取值方式切换（静态值/表达式）', () => {
    it('静态 → 表达式：初值 = 当前字面原文，一步历史', () => {
        const editor = makeEditor([makeTextLayer({ text: '普通文案' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.toggleDataMode(TEXT_FIELD)
        })

        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.expression).toBe('普通文案')
        expect(layer?.type === 'TextLayer' && layer.text).toBe('普通文案')
        expect(editor.store.history).toHaveLength(1)
    })

    it('表达式 → 静态：字面接管（值保持现镜像），一步历史', () => {
        const expression = '{{certCode}}'
        const editor = makeEditor([makeTextLayer({ text: expression, expression })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.toggleDataMode(TEXT_FIELD)
        })

        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.expression).toBeNull()
        expect(layer?.type === 'TextLayer' && layer.text).toBe(expression)
        expect(editor.store.history).toHaveLength(1)
    })

    it('防御：非 data 字段 / 未选中（画布级）均空转', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        const specField: FieldDef = { key: ['position', 'x'], label: 'X', control: 'number', integer: true }

        act(() => {
            editor.setSelection(['layers', 0])
            result.current.toggleDataMode(specField)
            editor.setSelection(null)
            result.current.toggleDataMode(TEXT_FIELD)
        })
        expect(editor.store.history).toHaveLength(0)
    })
})

describe('位置与尺寸组面板桥', () => {
    it('layerBox：EditorSession.layerBoxAt 切片（选中驱动，gizmo 同源）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        expect(result.current.layerBox).toBeNull() // 未选中
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current.layerBox).toEqual(editor.layerBoxAt(['layers', 0]))
        expect(result.current.isPreviewBox).toBe(false)
        act(() => {
            editor.setSelection(null)
        })
        expect(result.current.layerBox).toBeNull()
    })

    it('isPreviewBox：选中路径含 template 段即预览盒（与内核 isTemplateSubtreePath 同义）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0, 'template', 'cells', 0, 'content'])
        })
        expect(result.current.isPreviewBox).toBe(true)
        act(() => {
            editor.setSelection(['layers', 0, 'rows', 0, 'cells', 0, 'content'])
        })
        expect(result.current.isPreviewBox).toBe(false)
    })

    it('anchorExpanded：store ui 分支投影，setAnchorExpanded 写回（会话记忆）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        expect(result.current.anchorExpanded).toBe(false)

        act(() => {
            result.current.setAnchorExpanded(true)
        })
        expect(result.current.anchorExpanded).toBe(true)
        expect(editor.store.ui.anchorExpanded).toBe(true)
        expect(editor.store.history).toHaveLength(0) // ui 分支不进历史

        // 面板外直改 store 也回灌投影（同一事实源）
        act(() => {
            editor.store.setAnchorExpanded(false)
        })
        expect(result.current.anchorExpanded).toBe(false)
    })
})

describe('选择切换闭合未收口事务', () => {
    it('live 提交后切换选择：开放 mergeKey 自动闭合（卸载丢焦不遗留开放步）', () => {
        const editor = makeEditor([makeTextLayer(), makeTextLayer({ text: '乙' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
            result.current.commit(X_FIELD, 12, false)
        })
        expect(editor.store.history[0]?.mergeKey).not.toBeNull()

        act(() => {
            editor.setSelection(['layers', 1])
        })

        expect(editor.store.history).toHaveLength(1)
        expect(editor.store.history[0]?.mergeKey).toBeNull()
    })
})

describe('订阅清理', () => {
    it('卸载注销订阅，退订幂等', () => {
        const editor = makeEditor([])
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = bind(editor)
        const unsubscribe = subscribeSpy.mock.results[0]?.value as () => void
        unmount()
        expect(() => unsubscribe()).not.toThrow()
    })
})

describe('rowsPathSource/rowsPathDrifted（点选器候选源与漂移判定）', () => {
    /** 三层嵌套 schema：order.items 行 = name 标量 + lines 数组；lines 行 = sku 标量 + subitems 数组 */
    const RAW_SCHEMA = {
        type: 'object',
        properties: {
            orderNo: { type: 'string' },
            order: {
                type: 'object',
                properties: {
                    items: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                name: { type: 'string' },
                                lines: {
                                    type: 'array',
                                    items: {
                                        type: 'object',
                                        properties: {
                                            sku: { type: 'string' },
                                            subitems: {
                                                type: 'array',
                                                items: { type: 'object', properties: { title: { type: 'string' } } },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    }

    /** 外层表（order.items）→ 内层表（lines）→ 叶表（subitems） */
    function nestedTableLayer(): Layer {
        const leafTable = tableLayer([], { rowsPath: 'subitems', template: rowTemplateLayer([cellLayer(makeTextLayer())]) })
        const innerTable = tableLayer([], { rowsPath: 'lines', template: rowTemplateLayer([cellLayer(leafTable)]) })
        return tableLayer([], { rowsPath: 'order.items', template: rowTemplateLayer([cellLayer(innerTable)]) })
    }

    it('schema 未注入 → null 源（门态，菜单钮不渲染）', () => {
        const editor = makeEditor([createTemplateTable({ rowsPath: 'order.items' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current.rowsPathSource).toBeNull()
    })

    it('根层表 = 根起点：剪枝候选（标量不出）按前缀给层，数组终点带 type array 语义标记', () => {
        const editor = makeEditor([createTemplateTable({ rowsPath: 'order.items' })])
        act(() => {
            editor.setDataSourceSchema(RAW_SCHEMA)
        })
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        const source = result.current.rowsPathSource
        if (source === null) throw new Error('schema 注入后应有源')
        // 头部层（''）：orderNo 标量剪掉，order 对象中间站在列
        const head = source('')
        expect(head).not.toBeNull()
        expect(head?.partial).toBe('')
        expect(head?.candidates.map((c) => c.path)).toEqual(['order'])
        // 尾点下钻层：items 数组终点，type 'array' 语义标记（徽标文案归组件层映射）
        const drill = source('order.')
        expect(drill).not.toBeNull()
        expect(drill?.candidates.map((c) => [c.path, c.type])).toEqual([['order.items', 'array']])
    })

    it('深层嵌套（两个 template 段）：判别件行相对逐级递归到叶起点（标量行键不出）', () => {
        const editor = makeEditor([nestedTableLayer()])
        act(() => {
            editor.setDataSourceSchema(RAW_SCHEMA)
        })
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0, 'template', 'cells', 0, 'content', 'template', 'cells', 0, 'content'])
        })

        const source = result.current.rowsPathSource
        if (source === null) throw new Error('深层嵌套应有源')
        const result2 = source('')
        expect(result2).not.toBeNull()
        expect(result2?.candidates.map((c) => c.path)).toEqual(['subitems'])
    })

    it('外层 rowsPath 漂移 → degraded null 源；漂移修复后随 doc 切片联动恢复', () => {
        const drifted = tableLayer([], {
            rowsPath: 'order.missing',
            template: rowTemplateLayer([cellLayer(makeTextLayer())]),
        })
        const editor = makeEditor([drifted])
        act(() => {
            editor.setDataSourceSchema(RAW_SCHEMA)
        })
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0, 'template', 'cells', 0, 'content'])
        })
        expect(result.current.rowsPathSource).toBeNull()

        act(() => {
            editor.updateSpec(['layers', 0], ['rowsPath'], 'order.items', { mergeKey: 'fix' })
        })
        const source = result.current.rowsPathSource
        if (source === null) throw new Error('修复后应有源')
        // 起点 = 外层行 schema（name 标量 + lines 数组）：候选只出 lines 终点
        expect(source('')?.candidates.map((c) => c.path)).toEqual(['lines'])
    })

    it('rowsPathDrifted：合法数组终点 = false；枚举不出/终点非数组 = true（判已提交值）', () => {
        const editor = makeEditor([createTemplateTable({ rowsPath: 'order.items' })])
        act(() => {
            editor.setDataSourceSchema(RAW_SCHEMA)
        })
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current.rowsPathDrifted).toBe(false)

        // 途经漂移（段缺失）→ 枚举不出
        act(() => {
            editor.updateSpec(['layers', 0], ['rowsPath'], 'order.missing', { mergeKey: 'd1' })
        })
        expect(result.current.rowsPathDrifted).toBe(true)
        // 终点非数组（对象落点）→ 漂移
        act(() => {
            editor.updateSpec(['layers', 0], ['rowsPath'], 'order', { mergeKey: 'd2' })
        })
        expect(result.current.rowsPathDrifted).toBe(true)
        // 数组内下钻（数组套数组内层不可达）→ 枚举不出
        act(() => {
            editor.updateSpec(['layers', 0], ['rowsPath'], 'order.items.lines', { mergeKey: 'd3' })
        })
        expect(result.current.rowsPathDrifted).toBe(true)

        // 修复为合法数组终点 → 随 doc 切片联动红退
        act(() => {
            editor.updateSpec(['layers', 0], ['rowsPath'], 'order.items', { mergeKey: 'fix' })
        })
        expect(result.current.rowsPathDrifted).toBe(false)
    })

    it('rowsPathDrifted：未绑 schema = 门态不判漂移（恒 false，弱提示替代标红）', () => {
        const editor = makeEditor([createTemplateTable({ rowsPath: 'whatever. drift' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current.rowsPathDrifted).toBe(false)
    })

    it('rowsPathDrifted：非模板表目标恒 false（字段面外不判定）；嵌套表按行相对起点判', () => {
        const editor = makeEditor([nestedTableLayer()])
        act(() => {
            editor.setDataSourceSchema(RAW_SCHEMA)
        })
        const { result } = bind(editor)
        // 未选中（画布级目标）：不判定
        expect(result.current.rowsPathDrifted).toBe(false)

        // 内层表选中：行相对起点 = items 行 schema，lines 是合法数组终点
        act(() => {
            editor.setSelection(['layers', 0, 'template', 'cells', 0, 'content'])
        })
        expect(result.current.rowsPathDrifted).toBe(false)
        // 行相对漂移：外层行 schema 下 sku 是叶表键，不在 items 行
        act(() => {
            editor.updateSpec(['layers', 0, 'template', 'cells', 0, 'content'], ['rowsPath'], 'sku', { mergeKey: 'd' })
        })
        expect(result.current.rowsPathDrifted).toBe(true)
    })
})

describe('会话内容独占：编辑会话投影与防御路由', () => {
    it('contentLocked：选中层即编辑层 → true；选中其他层/退出 → false', () => {
        const editor = makeEditor([makeTextLayer(), makeTextLayer({ text: '乙' })])
        const { result } = bind(editor)
        expect(result.current.contentLocked).toBe(false)

        act(() => {
            editor.setSelection(['layers', 0])
            editor.beginTextEdit(['layers', 0])
        })
        expect(result.current.contentLocked).toBe(true)

        // 会话保持、选择走开：面板显示别的层，不锁
        act(() => {
            editor.setSelection(['layers', 1])
        })
        expect(result.current.contentLocked).toBe(false)

        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(result.current.contentLocked).toBe(true)
        act(() => {
            editor.commitTextEdit('退出')
        })
        expect(result.current.contentLocked).toBe(false)
    })

    it('toggleDataMode 会话期路由：只翻会话标志（零文档变更零历史步）', () => {
        const editor = makeEditor([makeTextLayer()])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
            editor.beginTextEdit(['layers', 0])
        })
        const docBefore = editor.store.doc

        act(() => {
            result.current.toggleDataMode(TEXT_FIELD)
        })

        expect(editor.store.ui.editing).toMatchObject({ path: ['layers', 0], expression: true })
        expect(editor.store.doc).toBe(docBefore)
        expect(editor.store.history).toHaveLength(0)
    })

    it('toggleDataMode 非会话期：经内核动作正常切换（一步历史，语义与直写同门）', () => {
        const editor = makeEditor([makeTextLayer({ text: '普通文案' })])
        const { result } = bind(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })

        act(() => {
            result.current.toggleDataMode(TEXT_FIELD)
        })
        const layer = editor.store.doc?.layers[0]
        expect(layer?.type === 'TextLayer' && layer.expression).toBe('普通文案')
        expect(editor.store.history).toHaveLength(1)

        act(() => {
            result.current.toggleDataMode(TEXT_FIELD)
        })
        const after = editor.store.doc?.layers[0]
        expect(after?.type === 'TextLayer' && after.expression).toBeNull()
        expect(editor.store.history).toHaveLength(2)
    })
})
