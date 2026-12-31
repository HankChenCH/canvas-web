/**
 * 显示适配视图变换（canvas-web-expression-editing 线显示适配轮）：
 * - 仅表达式标记文本层参与：源文超出图层盒时显示字号从设定值逐级下调至容纳，
 *   下限 8px、容纳即设定字号（只缩不放），视图层几何逐盒钉定（auto 标志清零写
 *   文档解析值）；
 * - 静态文本层与未命中子树结构共享引用，超盒溢出行为与现状一致；
 * - 表格格内（TableCellLayer content）承载的标记文本层同款递归覆盖（含模板表
 *   预览行——组装序在模板预览之后）；
 * - 文档 wire 字节零变化：触发收缩的文档 encode 往返恒等、fontSize 原值保留。
 *
 * 期望值均为手算字面量（核心包缺省启发式度量：ASCII 0.55/字 × 字号，CJK 1/字；
 * 缺省断行器 CJK 字间皆可断、逐行装满；行高 = ceil(字号 × lineHeight)），不镜像
 * 被测实现。
 */
import { describe, expect, it } from 'vitest'

import {
    decodeGraph,
    encodeGraph,
    renderCanvas,
    withTemplatePreview,
    type Canvas,
    type RenderBackend,
    type TableLayer,
    type TextLayer,
} from '@hankchen/canvas'

import { withDisplayFit } from '../../src/session/displayFit'
import { EditorSession } from '../../src/session/editor'
import {
    cellLayer,
    imageLayer,
    rowLayer,
    shapeWire,
    tableLayer,
    textLayer,
    wireNode,
} from '../support/fixtures'

const nullScheduler = () => () => {}

const canvasOf = (layers: Canvas['layers'], width = 200, height = 200): Canvas => ({
    width,
    height,
    background: null,
    layers,
})

/** 记录文本绘制调用的后端替身：断言视图经渲染模板画出的字号与行内容 */
const recordTextBackend = () => {
    const drawn: { line: string; fontSize: number }[] = []
    const backend: RenderBackend = {
        begin() {},
        end() {
            return null
        },
        drawRect() {},
        drawImage() {},
        drawText(line, _x, _y, options) {
            drawn.push({ line, fontSize: options.fontSize })
        },
    }
    return { backend, drawn }
}

/** 10 个 CJK 字（每字宽 = 字号）：盒宽 24 时字号 >12 每行 1 字、≤12 每行 2 字 */
const CJK_TEN = '一二三四五六七八九十'

/** autowrap 开的溢出样本：盒 24×60，16 号 10 行 × 行高 20 = 200 超高 */
const overflowWrapLayer = () =>
    textLayer({
        expression: '{{certName}}',
        text: CJK_TEN,
        autowrap: true,
        fontSize: 16,
        shape: { width: 24, height: 60 },
    })

/** autowrap 关的溢出样本：盒宽 25，5 ASCII 字宽 2.75 × 字号（16 号 44 超宽） */
const overflowSingleLineLayer = () =>
    textLayer({
        expression: '{{certNo}}',
        text: 'abcde',
        fontSize: 16,
        shape: { width: 25, height: 60 },
    })

describe('withDisplayFit（显示适配视图变换）', () => {
    it('autowrap 开：源文超盒时显示字号缩至断行容纳（16→10），画布按该字号画出完整源文', () => {
        const view = withDisplayFit(canvasOf([overflowWrapLayer()]))
        // 手算：字号 12 → 5 行 × 15 = 75 超高、11 → 5 × 14 = 70 超高、
        // 10 → 5 行 × ceil(12) = 60 恰容 → 首个容纳字号 10
        expect(view.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 10 })
        const { backend, drawn } = recordTextBackend()
        renderCanvas(view, backend)
        expect(drawn.map((t) => t.line).join('')).toBe(CJK_TEN)
        expect(drawn).toHaveLength(5)
        expect(drawn.every((t) => t.fontSize === 10)).toBe(true)
    })

    it('autowrap 关：源文超盒时按单行度量宽缩至容纳（16→9）', () => {
        const view = withDisplayFit(canvasOf([overflowSingleLineLayer()]))
        // 手算：5 ASCII 字宽 2.75 × 字号；10 → 27.5 超 25、9 → 24.75 容 → 9
        expect(view.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 9 })
    })

    it('表格行格内承载的标记文本层经同一变换获得适配显示字号与几何钉定', () => {
        const table = tableLayer([rowLayer([cellLayer(overflowSingleLineLayer())])])
        const view = withDisplayFit(canvasOf([table]))
        const cellContent = (view.layers[0] as TableLayer).rows[0]?.cells[0]?.content
        expect(cellContent).toMatchObject({ type: 'TextLayer', fontSize: 9 })
    })

    it('模板表预览行格内的标记文本层同款适配（组装序在模板预览之后）', () => {
        const doc = decodeGraph({
            canvas: { width: 400, height: 300 },
            layers: [
                wireNode('TableLayer', shapeWire(320, 120), {
                    priority: 10,
                    data: { rowsPath: 'order.items' },
                    template: wireNode('TableRowTemplate', shapeWire(320, 60), {
                        cells: [
                            wireNode('TableCellLayer', shapeWire(25, 60), {
                                content: wireNode('TextLayer', shapeWire(25, 20), {
                                    data: {
                                        valueType: 'ExpressionValue',
                                        expression: '{{a}}',
                                        value: '{{a}}',
                                    },
                                }, {
                                    fontFamily: { font: '', fontSize: 16, fontColor: '#000000', angle: 0, autowrap: false },
                                }),
                            }),
                        ],
                    }),
                }),
            ],
        })
        // 组装序：模板态表格先实例化预览行，显示适配再过一遍（预览视图家族顺序）
        const view = withDisplayFit(withTemplatePreview(doc))
        const cellContent = (view.layers[0] as TableLayer).rows[0]?.cells[0]?.content
        // '{{a}}' 5 ASCII 字宽 2.75 × 字号；盒宽 25 → 10 号 27.5 超、9 号 24.75 容
        expect(cellContent).toMatchObject({ type: 'TextLayer', fontSize: 9 })
    })

    it('源文按设定字号已容纳时显示字号等于设定字号、图层引用原样（只缩不放）', () => {
        const layer = textLayer({
            expression: '{{certName}}',
            text: CJK_TEN,
            autowrap: true,
            fontSize: 16,
            shape: { width: 24, height: 200 },
        })
        const doc = canvasOf([layer])
        // 手算：16 号 10 行 × 行高 20 = 200 恰容盒高 200 → 不缩
        const view = withDisplayFit(doc)
        expect(view).toBe(doc)
        expect(view.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 16 })
    })

    it('未标记表达式的静态文本层视图引用与文档相等、超盒溢出原样保留', () => {
        const staticOverflow = textLayer({
            text: '静态超盒长文本不收缩',
            fontSize: 16,
            shape: { width: 10, height: 10 },
        })
        const doc = canvasOf([overflowSingleLineLayer(), staticOverflow])
        const view = withDisplayFit(doc)
        expect(view).not.toBe(doc)
        expect(view.layers[1]).toBe(staticOverflow)
        expect(view.layers[1]).toMatchObject({
            type: 'TextLayer',
            text: '静态超盒长文本不收缩',
            fontSize: 16,
        })
        expect(view.layers[0]).toMatchObject({ fontSize: 9 })
    })

    it('画布无任何标记文本层时返回原画布引用', () => {
        const doc = canvasOf([textLayer(), imageLayer()])
        expect(withDisplayFit(doc)).toBe(doc)
    })

    it('源文缩到 8px 下限仍放不下时显示字号为 8 且源文原样不截断不删行', () => {
        const view = withDisplayFit(
            canvasOf([
                textLayer({
                    expression: '{{certNo}}',
                    text: 'abcdefghij',
                    fontSize: 16,
                    shape: { width: 30, height: 60 },
                }),
            ]),
        )
        // 手算：10 ASCII 字宽 5.5 × 字号，8 → 44 仍超 30 → 下限兜底
        expect(view.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 8, text: 'abcdefghij' })
    })

    it('设定字号不高于 8px 时保持设定字号不放大', () => {
        const below = textLayer({
            expression: '{{certNo}}',
            text: 'abcdefghij',
            fontSize: 6,
            shape: { width: 30, height: 60 },
        })
        const atFloor = textLayer({
            expression: '{{certNo}}',
            text: 'abcdefghij',
            fontSize: 8,
            shape: { width: 30, height: 60 },
        })
        const view = withDisplayFit(canvasOf([below, atFloor]))
        expect(view.layers[0]).toMatchObject({ fontSize: 6 })
        expect(view.layers[1]).toMatchObject({ fontSize: 8 })
    })

    it('设定字号为 Infinity 时有界终止：显示字号原样保持设定值、不进递减扫描', () => {
        const view = withDisplayFit(canvasOf([
            textLayer({
                expression: '{{certNo}}',
                text: 'abcdefghij',
                fontSize: Number.POSITIVE_INFINITY,
                shape: { width: 30, height: 60 },
            }),
        ]))
        expect(view.layers[0]).toMatchObject({
            type: 'TextLayer',
            fontSize: Number.POSITIVE_INFINITY,
            text: 'abcdefghij',
        })
    })

    it('设定字号为超大有限值（1e9）时有界终止：显示字号按容纳语义落 9', () => {
        const view = withDisplayFit(canvasOf([
            textLayer({
                expression: '{{certNo}}',
                text: 'abcde',
                fontSize: 1e9,
                shape: { width: 25, height: 60 },
            }),
        ]))
        // 手算（与 16 号同门）：5 ASCII 字宽 2.75 × 字号；1e9 号远超盒宽 25 →
        // 容纳区间内首个容纳字号 9（2.75 × 9 = 24.75 ≤ 25）
        expect(view.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 9, text: 'abcde' })
    })

    it('autoWidth 文本层以文档解析宽钉定：视图清标志写解析值、字号不受影响', () => {
        const view = withDisplayFit(
            canvasOf([
                textLayer({
                    expression: '{{certNo}}',
                    text: 'abcdefgh',
                    fontSize: 16,
                    shape: { width: 0, height: 50, autoWidth: true },
                }),
            ]),
        )
        // 手算：8 ASCII 字自然宽 0.55 × 8 × 16 = 70.4 → 解析宽 ceil 71；
        // 内容区 71 ≥ 70.4 容纳 → 字号保持 16
        expect(view.layers[0]).toMatchObject({
            type: 'TextLayer',
            fontSize: 16,
            shape: { autoWidth: false, width: 71, height: 50 },
        })
    })

    it('autoHeight 文本层以文档解析高钉定：视图清标志写解析值', () => {
        const view = withDisplayFit(
            canvasOf([
                textLayer({
                    expression: '{{certName}}',
                    text: CJK_TEN,
                    autowrap: true,
                    fontSize: 16,
                    shape: { width: 24, height: 0, autoHeight: true },
                }),
            ]),
        )
        // 手算：盒宽 24、16 号每行 1 字 → 10 行 × 行高 ceil(19.2) = 20 → 解析高 200
        expect(view.layers[0]).toMatchObject({
            type: 'TextLayer',
            fontSize: 16,
            shape: { autoHeight: false, width: 24, height: 200 },
        })
    })

    it('触发收缩的标记文本层文档 encode 往返字节不变、fontSize 原值保留', () => {
        const doc = decodeGraph({
            canvas: { width: 400, height: 300 },
            layers: [
                wireNode('TextLayer', shapeWire(25, 60), {
                    priority: 10,
                    data: {
                        valueType: 'ExpressionValue',
                        expression: '{{certNo}}',
                        value: '{{certNo}}',
                    },
                }, {
                    fontFamily: { font: '', fontSize: 16, fontColor: '#000000', angle: 0, autowrap: false },
                }),
            ],
        })
        const bytesBefore = JSON.stringify(encodeGraph(doc))
        const session = new EditorSession({ scheduleFrame: nullScheduler })
        session.openDocument(doc)
        const view = session.previewCanvas
        // '{{certNo}}' 10 ASCII 字宽 5.5 × 字号；盒宽 25 → 8 号 44 仍超 → 下限 8
        expect(view?.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 8 })
        const after = session.store.doc
        expect(after).not.toBeNull()
        const bytesAfter = JSON.stringify(encodeGraph(after as Canvas))
        expect(bytesAfter).toBe(bytesBefore)
        expect(JSON.stringify(encodeGraph(decodeGraph(JSON.parse(bytesBefore))))).toBe(bytesBefore)
        expect((doc.layers[0] as TextLayer).fontSize).toBe(16)
    })

    it('previewCanvas 组装序：模板预览之后再过显示适配，文档 fontSize 不动', () => {
        const doc = decodeGraph({
            canvas: { width: 400, height: 300 },
            layers: [
                wireNode('TextLayer', shapeWire(24, 60), {
                    priority: 10,
                    data: {
                        valueType: 'ExpressionValue',
                        expression: CJK_TEN,
                        value: CJK_TEN,
                    },
                }, {
                    fontFamily: { font: '', fontSize: 16, fontColor: '#000000', angle: 0, autowrap: true },
                }),
            ],
        })
        const session = new EditorSession({ scheduleFrame: nullScheduler })
        session.openDocument(doc)
        const view = session.previewCanvas
        // 手算（wire 行高 1，行高 = 字号）：13 号每行 1 字 → 10 × 13 = 130 超高、
        // 12 号每行 2 字 → 5 × 12 = 60 恰容 → 首个容纳字号 12
        expect(view?.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 12 })
        expect(doc.layers[0]).toMatchObject({ type: 'TextLayer', fontSize: 16 })
    })
})
