// @vitest-environment jsdom
/**
 * useLayerPanel 切片桥测试（react useSyncExternalStore 接线，vue 版
 * useLayerPanel 测试镜像）：大纲投影面板序（视觉顶在先）、选择/悬停/重命名会话
 * 切片双向同步、锁定集合投影喂进内核纯投影、openDocument 换文档全重置、卸载
 * 注销订阅。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type FrameScheduler, type Layer, type TableRowLayer } from '@hankchen/canvas-editor'

import { isUpperHalf, useLayerPanel } from '../../src/layer-panel/useLayerPanel'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(layers: readonly Layer[]): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return editor
}

describe('useLayerPanel（图层面板切片桥）', () => {
    it('大纲切片 = 面板序（视觉顶在先），文档变更后重算', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        const { result } = renderHook(() => useLayerPanel(editor))
        expect(result.current.outline.map((node) => node.path)).toEqual([['layers', 1], ['layers', 0]])

        // 新增 → 大纲重算（新层置顶在先）
        act(() => {
            editor.addRootLayer('TextLayer')
        })
        expect(result.current.outline.map((node) => node.path)).toEqual([
            ['layers', 2],
            ['layers', 1],
            ['layers', 0],
        ])
    })

    it('选择/悬停/重命名切片双向同步：面板与画布共用同一 ui 分支', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        const { result } = renderHook(() => useLayerPanel(editor))

        act(() => {
            editor.setSelection(['layers', 0])
            editor.setHovered(['layers', 1])
        })
        expect(result.current.selection).toEqual(['layers', 0])
        expect(result.current.hovered).toEqual(['layers', 1])

        act(() => {
            editor.beginRename(['layers', 1])
        })
        expect(result.current.renaming).toEqual(['layers', 1])

        // 结构重排重映射选择（画布侧拖动同一数据源）
        act(() => {
            editor.moveRootLayer(0, 2)
        })
        expect(result.current.selection).toEqual(['layers', 1])
    })

    it('锁定集合投影喂进大纲（lockedPaths 经 ui 分支实时投影）', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '甲' }),
            textLayer({ priority: 20, text: '乙' }),
        ])
        const { result } = renderHook(() => useLayerPanel(editor))
        expect(result.current.outline.every((node) => node.locked === false)).toBe(true)

        act(() => {
            editor.toggleLayerLock(['layers', 1])
        })
        expect(result.current.outline[0]?.locked).toBe(true)

        act(() => {
            editor.toggleLayerLock(['layers', 1])
        })
        expect(result.current.outline[0]?.locked).toBe(false)
    })

    it('卸载注销订阅：退订幂等', () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useLayerPanel(editor))
        const unsubscribe = subscribeSpy.mock.results[0]?.value
        if (unsubscribe === undefined) throw new Error('subscribe 未被调用')
        unmount()
        expect(() => unsubscribe()).not.toThrow()
    })

    it('openDocument 换文档重置：锁定/选择/悬停/重命名镜像随 doc 通知重同步', () => {
        // 两个文档同层数：换文档后旧锁路径在新文档同下标可解析——
        // 镜像不重读就会把旧锁误标到新文档的层上（工单 03 目验抓获）
        const editor = makeEditor([
            textLayer({ priority: 30, text: '甲' }),
            textLayer({ priority: 20, text: '乙' }),
            textLayer({ priority: 10, text: '丙' }),
        ])
        const { result } = renderHook(() => useLayerPanel(editor))

        act(() => {
            editor.toggleLayerLock(['layers', 2])
            editor.setSelection(['layers', 0])
        })
        expect(result.current.outline[0]?.locked).toBe(true)
        expect(result.current.selection).toEqual(['layers', 0])

        act(() => {
            editor.openDocument({
                width: 400,
                height: 300,
                background: null,
                layers: [
                    textLayer({ priority: 30, text: '新甲' }),
                    textLayer({ priority: 20, text: '新乙' }),
                    textLayer({ priority: 10, text: '新丙' }),
                ],
            })
        })
        expect(result.current.outline.every((node) => node.locked === false)).toBe(true)
        expect(result.current.selection).toBeNull()
        expect(result.current.hovered).toBeNull()
        expect(result.current.renaming).toBeNull()
    })
})

// ---- 模板态表格的大纲边界（TableLayer V2） ----

const strictShape = (width: number, height: number, autoHeight = false) => ({
    width,
    height,
    autoWidth: false,
    autoHeight,
    lineHeight: 1.2,
    padding: { top: 0, bottom: 0, left: 0, right: 0 },
    border: { top: null, bottom: null, left: null, right: null },
    backgroundColor: null,
})
const strictAlign = { horizontal: 'left' as const, vertical: 'top' as const }
const strictPosition = { anchor: 'top-left' as const, x: 0, y: 0 }

/** 模板态表格（rows 空 + 行模板带一个标记文本格） */
const templateTableLayer = (): Layer => ({
    type: 'TableLayer',
    name: '',
    visible: true,
    priority: 5,
    shape: strictShape(600, 200),
    align: strictAlign,
    position: strictPosition,
    template: {
        type: 'TableRowTemplate',
        name: '',
        visible: true,
        priority: 0,
        shape: strictShape(600, 0, true),
        align: strictAlign,
        position: strictPosition,
        cells: [
            {
                type: 'TableCellLayer',
                name: '',
                visible: true,
                priority: 0,
                shape: strictShape(240, 0, true),
                align: strictAlign,
                position: strictPosition,
                content: {
                    type: 'TextLayer',
                    name: '',
                    visible: true,
                    priority: 0,
                    shape: strictShape(240, 0, true),
                    align: { horizontal: 'left', vertical: 'bottom' },
                    position: strictPosition,
                    text: '姓名：{{row.name}}（{{$index}}）',
                    expression: '姓名：{{row.name}}（{{$index}}）',
                    font: '',
                    fontSize: 16,
                    fontColor: '#000000',
                    angle: 0,
                    autowrap: false,
                },
            },
        ],
    },
    rowsPath: 'order.items',
    rows: [],
})

const emptyRowLayer = (): TableRowLayer => ({
    type: 'TableRowLayer',
    name: '',
    visible: true,
    priority: 0,
    shape: strictShape(600, 60),
    align: strictAlign,
    position: strictPosition,
    cells: [],
})

describe('useLayerPanel：模板态表格的大纲边界', () => {
    it('模板态表格进大纲：行模板子节点走替身路径 + templated 标记', () => {
        const editor = makeEditor([templateTableLayer()])
        const { result } = renderHook(() => useLayerPanel(editor))

        const tableNode = result.current.outline[0]
        expect(tableNode?.type).toBe('TableLayer')
        expect(tableNode?.path).toEqual(['layers', 0])
        expect(tableNode?.templated).toBe(true)
        expect(tableNode?.children).toHaveLength(1)
        expect(tableNode?.children[0]?.role).toBe('templateRow')
        expect(tableNode?.children[0]?.path).toEqual(['layers', 0, 'template'])
    })

    it('模板格/内容照旧 cell/content 角色，路径含 template 段', () => {
        const editor = makeEditor([templateTableLayer()])
        const { result } = renderHook(() => useLayerPanel(editor))

        const templateNode = result.current.outline[0]?.children[0]
        expect(templateNode?.children).toHaveLength(1)
        const cellNode = templateNode?.children[0]
        expect(cellNode?.role).toBe('cell')
        expect(cellNode?.path).toEqual(['layers', 0, 'template', 'cells', 0])
        expect(cellNode?.children[0]?.role).toBe('content')
        expect(cellNode?.children[0]?.path).toEqual(['layers', 0, 'template', 'cells', 0, 'content'])
    })

    it('对照：V1 rows 表格的行仍进大纲（空壳边界只属模板态）', () => {
        const v1 = templateTableLayer()
        const table: Layer = v1.type === 'TableLayer' ? { ...v1, template: null, rowsPath: '', rows: [emptyRowLayer()] } : v1
        const editor = makeEditor([table])
        const { result } = renderHook(() => useLayerPanel(editor))

        const tableNode = result.current.outline[0]
        expect(tableNode?.type).toBe('TableLayer')
        expect(tableNode?.children).toHaveLength(1)
        expect(tableNode?.children[0]?.type).toBe('TableRowLayer')
    })
})

describe('isUpperHalf（dragover 落点纯函数）', () => {
    it('指针纵移落在行上半（offsetY < 高/2）= true；下半 = false', () => {
        expect(isUpperHalf(10, 32)).toBe(true)
        expect(isUpperHalf(16, 32)).toBe(false)
        expect(isUpperHalf(20, 32)).toBe(false)
    })

    it('高度退化（jsdom rect=0）视为下半', () => {
        expect(isUpperHalf(0, 0)).toBe(false)
    })
})
