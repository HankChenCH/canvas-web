// @vitest-environment jsdom
/**
 * useDocumentExchange 文档交换 hook 测试（spec 20261201-d840 FR-9，工单 0433）。
 *
 * seam = shared 域 hook 公共面：codec 注入 @hankchen/canvas 的 decodeGraph/
 * encodeGraph——与 vue 宿主（playground App.vue 载入/保存路径）完全同一对函数，
 * 「同 API 语义往返」由此成立。期望值全部独立手算（wire 字面量 + 编辑后的字段
 * 值），不经实现逻辑推导。
 *
 * 覆盖：载入 → 编辑 → 取出往返（取出含全部编辑改动）；非法文档显式抛错并指认
 * 原因、不静默、文档状态零触碰（不渲染半态）；内核宽进解码语义透传；doc 快照
 * 随载入同步。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { decodeGraph, encodeGraph } from '@hankchen/canvas'
import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { useDocumentExchange } from '../../src/shared/useDocumentExchange'

const nullScheduler: FrameScheduler = () => () => {}

/** 手写 wire 图字面量（独立期望源，与 playground demoGraph 无关）：单 ImageLayer */
const DEMO_WIRE = {
    canvas: { width: 800, height: 600 },
    layers: [
        {
            type: 'ImageLayer',
            priority: 10,
            spec: {
                shape: { width: 320, height: 200 },
                position: { x: 10, y: 20 },
            },
            data: { valueType: 'StaticValue', value: '/demo-cover.svg' },
        },
    ],
}

function makeHook() {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    const codec = { decode: decodeGraph, encode: encodeGraph }
    return { editor, ...renderHook(() => useDocumentExchange(editor, codec)) }
}

describe('useDocumentExchange（文档交换 hook，FR-9）', () => {
    it('载入 → 编辑 → 取出：取出 wire 含全部编辑改动（画布宽 + 图层源两处）', () => {
        const { editor, result } = makeHook()
        act(() => {
            result.current.loadDocument(JSON.parse(JSON.stringify(DEMO_WIRE)))
        })
        expect(result.current.doc?.width).toBe(800)

        // 编辑两处（内核 EditorSession 公共面，与 vue 宿主同一 API）
        act(() => {
            editor.updateCanvasProp('width', 960)
            editor.updateData(['layers', 0], '/edited-cover.svg')
        })

        const wire = result.current.extractDocument() as ReturnType<typeof encodeGraph>
        // 手算期望：编辑后的画布宽与图层源，缺一即「取出丢改动」
        expect(wire.canvas?.width).toBe(960)
        expect(wire.layers).toHaveLength(1)
        expect((wire.layers?.[0] as { data?: { value?: unknown } }).data?.value).toBe('/edited-cover.svg')
    })

    it('取出与 vue 宿主保存同源：wire 再解码得编辑后文档（往返恒等硬契约）', () => {
        const { editor, result } = makeHook()
        act(() => {
            result.current.loadDocument(JSON.parse(JSON.stringify(DEMO_WIRE)))
        })
        act(() => {
            editor.updateCanvasProp('height', 450)
        })
        const wire = result.current.extractDocument() as ReturnType<typeof encodeGraph>
        const reopened = decodeGraph(JSON.parse(JSON.stringify(wire)))
        expect(reopened.height).toBe(450)
        expect(reopened.layers).toHaveLength(1)
    })

    it('无文档时取出返回 null，不产空 wire', () => {
        const { result } = makeHook()
        expect(result.current.doc).toBeNull()
        expect(result.current.extractDocument()).toBeNull()
    })

    it('载入非法文档显式抛错并指认原因（未知图层类型），doc 保持原文档不渲染半态', () => {
        const { result } = makeHook()
        act(() => {
            result.current.loadDocument(JSON.parse(JSON.stringify(DEMO_WIRE)))
        }
        )
        const docBefore = result.current.doc
        const illegal = { canvas: { width: 1, height: 1 }, layers: [{ type: 'Nope' }] }
        expect(() =>
            act(() => {
                result.current.loadDocument(illegal)
            }),
        ).toThrow(/Nope/)
        // 不渲染半态：抛错路径文档状态零触碰（引用与内容均保持载入时文档）
        expect(result.current.doc).toBe(docBefore)
    })

    it('模板态双键冲突原样透传（template_rows_conflict），不静默降级', () => {
        const { result } = makeHook()
        const illegal = {
            canvas: { width: 1, height: 1 },
            layers: [
                {
                    type: 'TableLayer',
                    template: { type: 'TableRowTemplate' },
                    rows: [],
                },
            ],
        }
        expect(() =>
            act(() => {
                result.current.loadDocument(illegal)
            }),
        ).toThrow(/template/)
    })

    it('内核宽进解码语义透传：缺键与字符串数字照常装载（不额外收紧校验）', () => {
        const { result } = makeHook()
        act(() => {
            result.current.loadDocument({
                canvas: { width: '500', height: 400 },
                layers: [],
            })
        })
        expect(result.current.doc?.width).toBe(500)
    })
})
