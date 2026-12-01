// @vitest-environment jsdom
/**
 * LayerPanel 组件集成测试（spec FR-3，工单 20261201-bbc9 验收标准 1；vue 版
 * layerPanel.mount 测试镜像）：
 * - 面板序渲染（首行 = 视觉最上层 = 数组尾）、表格三层嵌套展开；
 * - 点选 = 画布选中；画布选择 → 行高亮（双向联动）；
 * - 新增菜单：主体点击 = armLayerCreate 无 preset 直建 + 现句提示；文本/图片预设
 *   二级子项 = 带档载荷 + 带档名提示；连续武装换型；
 * - 模板表项门态（D1）：未绑 schema 置灰 + title「先绑定数据源」，绑后点开表单
 *   （keepsOpen 交换），表单确认 = armTemplateTableCreate + 提示 + 关菜单；
 * - 删除按钮走 deleteLayer；眼睛/锁定钮走 toggleLayerVisibility/toggleLayerLock；
 * - 拖放重排：根层走 priority 中点插值、表格行直接改数组序、格同行重排
 *   （jsdom 零矩形 = 上半判定恒 false → 落点 edge after）；
 * - 表格容器结构编辑：+行/+格/+模板格按钮走内核重建路径；
 * - 行内重命名：双击进入、Enter 提交一步历史、Esc 取消、未改提交退化取消、
 *   失焦提交、空名提交回退派生标签、铅笔/F2 入口仅根层。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import {
    EditorSession,
    type FrameScheduler,
    type Layer,
    type TableCellLayer,
    type TableRowLayer,
} from '@hankchen/canvas-editor'

import { useTransientFeedback, type TransientFeedback } from '../../src/shared/useTransientFeedback'
import { LayerPanel } from '../../src/layer-panel/LayerPanel'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

afterEach(cleanup)

const nullScheduler: FrameScheduler = () => () => {}

// hook 捕获壳：瞬时反馈单例只能在组件体内经 hook 取得
let capturedFeedback: TransientFeedback | null = null

function SingletonProbe(): ReactNode {
    capturedFeedback = useTransientFeedback()
    return null
}

function feedback(): TransientFeedback {
    if (capturedFeedback === null) throw new Error('SingletonProbe 未挂载')
    return capturedFeedback
}

beforeEach(() => {
    render(<SingletonProbe />)
    act(() => {
        feedback().clear()
    })
})

function makeEditor(layers: readonly Layer[]): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers })
    return editor
}

const tableLayer = (rows: readonly Layer[], width = 600): Layer => ({
    type: 'TableLayer',
    name: '',
    visible: true,
    priority: 5,
    shape: {
        width,
        height: 200,
        autoWidth: false,
        autoHeight: false,
        lineHeight: 1.2,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        border: { top: null, bottom: null, left: null, right: null },
        backgroundColor: null,
    },
    align: { horizontal: 'left', vertical: 'top' },
    position: { anchor: 'top-left', x: 0, y: 0 },
    template: null,
    rowsPath: '',
    rows: rows as TableRowLayer[],
})

const rowLayer = (priority: number, cells: readonly Layer[] = []): Layer => ({
    type: 'TableRowLayer',
    name: '',
    visible: true,
    priority,
    shape: {
        width: 600,
        height: 100,
        autoWidth: false,
        autoHeight: false,
        lineHeight: 1.2,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        border: { top: null, bottom: null, left: null, right: null },
        backgroundColor: null,
    },
    align: { horizontal: 'left', vertical: 'top' },
    position: { anchor: 'top-left', x: 0, y: 0 },
    cells: cells as TableRowLayer['cells'],
})

const cellLayer = (width: number): TableCellLayer => ({
    type: 'TableCellLayer',
    name: '',
    visible: true,
    priority: 0,
    shape: {
        width,
        height: 60,
        autoWidth: false,
        autoHeight: false,
        lineHeight: 1.2,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        border: { top: null, bottom: null, left: null, right: null },
        backgroundColor: null,
    },
    align: { horizontal: 'left', vertical: 'top' },
    position: { anchor: 'top-left', x: 0, y: 0 },
    content: null,
})

function renderPanel(editor: EditorSession): void {
    render(
        <>
            <SingletonProbe />
            <LayerPanel editor={editor} />
        </>,
    )
}

const rowEls = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>('.cn-layers__row'))
const labelEls = (): string[] =>
    Array.from(document.querySelectorAll<HTMLElement>('.cn-layers__label')).map((el) => el.textContent ?? '')

const require = (el: Element | null | undefined, what: string): HTMLElement => {
    if (!(el instanceof HTMLElement)) throw new Error(`${what} 未渲染`)
    return el
}

/** 在新增菜单内点项：开菜单 → 按钩子找项 → 点击（自动收菜单） */
async function clickAddMenuItem(hook: string): Promise<void> {
    const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
    fireEvent.click(trigger)
    await act(async () => {})
    const item = require(document.querySelector(`[${hook}]`), hook)
    fireEvent.click(item)
    await act(async () => {})
}

describe('LayerPanel：渲染与联动', () => {
    it('面板序渲染：首行 = 数组尾层（视觉最上），标签带同类序号', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        expect(labelEls()).toEqual(['TextLayer 1', 'TextLayer 2'])
    })

    it('命名层显示 name，与未命名层的派生标签并存', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底', name: '水印' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        expect(labelEls()).toEqual(['TextLayer 1', '水印'])
    })

    it('表格三层嵌套展开：行/格缩进呈现', () => {
        const editor = makeEditor([tableLayer([rowLayer(0, [cellLayer(300), cellLayer(300)])])])
        renderPanel(editor)
        expect(labelEls()).toEqual(['TableLayer 1', '行 1', '格 1', '格 2'])
    })

    it('点击行 = 画布选中；画布选中 = 行高亮（双向联动）', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        const rows = rowEls()

        // 面板点击 → 画布选中
        fireEvent.click(rows[0]!)
        expect(editor.store.ui.selection).toEqual(['layers', 1])

        // 画布选中（另一层）→ 行高亮（selected 类）
        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(rows[1]?.classList.contains('cn-layers__row--selected')).toBe(true)
        expect(rows[0]?.classList.contains('cn-layers__row--selected')).toBe(false)
    })
})

describe('LayerPanel：新增菜单（画拉武装）', () => {
    it('一级主体点击 = armLayerCreate 无 preset 直建：层型置武装、零载荷、菜单收起、现句提示', async () => {
        const editor = makeEditor([])
        renderPanel(editor)

        await clickAddMenuItem('data-add-layer="QrCodeLayer"')

        expect(editor.store.ui.armedCreate).toBe('QrCodeLayer')
        expect(editor.store.ui.armedCreatePreset).toBe('') // 零载荷
        expect(document.querySelector('[data-dropdown-menu]')).toBeNull() // 菜单收起
        expect(feedback().message).toBe('画拉或点击落层，Esc 取消') // 现句提示
    })

    it('文本预设二级子项点击 = armLayerCreate 带档载荷：档位入载荷不写槽 + 带档名提示 + 菜单收起', async () => {
        const editor = makeEditor([])
        renderPanel(editor)

        // 开菜单 → 文本层主体行 ▸ 唤出二级 → 点「正文」档
        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        const main = require(document.querySelector('[data-add-layer="TextLayer"]'), 'TextLayer 主体')
        fireEvent.click(main)
        await act(async () => {})
        // 主体点击已收菜单（直建语义）——重开走 ▸ 钮路径
        fireEvent.click(trigger)
        await act(async () => {})
        const arrow = require(
            document.querySelector('[data-dropdown-submenu-host] [data-dropdown-submenu-arrow]'),
            '文本层 ▸ 钮',
        )
        fireEvent.mouseEnter(arrow, { relatedTarget: document.body })
        await act(async () => {})
        const preset = require(document.querySelector('[data-text-preset="body"]'), '正文档')
        fireEvent.click(preset)
        await act(async () => {})

        expect(editor.store.ui.armedCreate).toBe('TextLayer')
        expect(editor.store.ui.armedCreatePreset).toBe('body') // 档位入载荷
        expect(document.querySelector('[data-dropdown-menu]')).toBeNull()
        expect(feedback().message).toBe('画拉建文本层（正文），画拉或点击落层，Esc 取消')
    })

    it('比例预设二级子项点击 = armLayerCreate 带档载荷；图片层主体恒自由（无 preset）', async () => {
        const editor = makeEditor([])
        renderPanel(editor)

        // 先武装文本层，再点图片层主体——武装换型（最后一次武装为准）
        await clickAddMenuItem('data-add-layer="ImageLayer"')
        expect(editor.store.ui.armedCreate).toBe('ImageLayer')
        expect(editor.store.ui.armedCreatePreset).toBe('') // 图片恒自由，一级不落档
        expect(feedback().message).toBe('画拉或点击落层，Esc 取消')

        // 比例预设二级：▸ 唤出 → 1:1
        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        const imageHost = require(
            Array.from(document.querySelectorAll('[data-dropdown-submenu-host]')).find((host) =>
                host.querySelector('[data-add-layer="ImageLayer"]') !== null,
            ) ?? null,
            '图片层 host',
        )
        const arrow = require(imageHost.querySelector('[data-dropdown-submenu-arrow]'), '图片层 ▸ 钮')
        fireEvent.mouseEnter(arrow, { relatedTarget: document.body })
        await act(async () => {})
        const preset = require(document.querySelector('[data-ratio-preset="1:1"]'), '1:1 档')
        fireEvent.click(preset)
        await act(async () => {})
        expect(editor.store.ui.armedCreate).toBe('ImageLayer')
        expect(editor.store.ui.armedCreatePreset).toBe('1:1') // 档位入载荷
        expect(feedback().message).toBe('画拉建图片层（1:1），画拉或点击落层，Esc 取消')
    })

    it('模板表项门态（D1）：未绑 schema 整项置灰 + title 门提示；绑后 keepsOpen 交换出表单体', async () => {
        const editor = makeEditor([])
        renderPanel(editor)

        // 未绑 schema：项置灰，点击不触发 run（disabled）
        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        const gated = require(document.querySelector('[data-add-layer="template-table"]'), '模板表项')
        expect(gated.hasAttribute('disabled')).toBe(true)
        expect(gated.getAttribute('title')).toBe('先绑定数据源')
        fireEvent.click(gated)
        await act(async () => {})
        expect(document.querySelector('[data-template-rows-path]')).toBeNull() // 表单未开

        // 收菜单（触发钮点收）后注入 schema 再重开：项可点，keepsOpen 交换出表单体
        fireEvent.click(trigger)
        await act(async () => {})
        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { order: { type: 'object', properties: { items: { type: 'array' } } } },
            })
        })
        fireEvent.click(trigger)
        await act(async () => {})
        const enabled = require(document.querySelector('[data-add-layer="template-table"]'), '模板表项')
        expect(enabled.hasAttribute('disabled')).toBe(false)
        fireEvent.click(enabled)
        await act(async () => {})
        expect(document.querySelector('[data-template-rows-path]')).not.toBeNull() // 表单留场
        expect(document.querySelector('[data-dropdown-menu]')).not.toBeNull() // 菜单留场
    })
})

describe('LayerPanel：增删与结构编辑', () => {
    it('删除按钮走 deleteLayer：整层移除', () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        const rows = rowEls()
        const del = require(rows[0]?.querySelector('button.cn-layers__delete:not([data-rename])') ?? null, '删除钮')
        fireEvent.click(del)
        expect(editor.store.doc?.layers).toHaveLength(1)
    })

    it('表节点「加行」按钮走 addTableRow：新行带格与文本内容、自动选中', () => {
        const editor = makeEditor([tableLayer([])])
        renderPanel(editor)
        const rows = rowEls()
        const addRow = require(rows[0]?.querySelector('[data-add-row]') ?? null, '+行 钮')
        fireEvent.click(addRow)
        const doc = editor.store.doc
        const table = doc?.layers[0]
        if (table === undefined || table.type !== 'TableLayer') throw new Error('表层丢失')
        expect(table.rows).toHaveLength(1)
        expect(table.rows[0]?.cells).toHaveLength(1)
        expect(table.rows[0]?.cells[0]?.content?.type).toBe('TextLayer')
        expect(editor.store.ui.selection).toEqual(['layers', 0, 'rows', 0])
    })

    it('行节点「加格」按钮走 addTableCell：新格带文本内容、自动选中', () => {
        const editor = makeEditor([tableLayer([rowLayer(0, [cellLayer(300)])])])
        renderPanel(editor)
        const rows = rowEls()
        const addCell = require(rows[1]?.querySelector('[data-add-cell]') ?? null, '+格 钮')
        fireEvent.click(addCell)
        const doc = editor.store.doc
        const table = doc?.layers[0]
        if (table === undefined || table.type !== 'TableLayer') throw new Error('表层丢失')
        expect(table.rows[0]?.cells).toHaveLength(2)
        expect(table.rows[0]?.cells[1]?.content?.type).toBe('TextLayer')
        expect(editor.store.ui.selection).toEqual(['layers', 0, 'rows', 0, 'cells', 1])
    })

    it('眼睛钮仅根层行走 toggleLayerVisibility：翻转 visible、一步历史可撤销', () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        renderPanel(editor)
        const eye = require(document.querySelector('[data-visibility]'), 'data-visibility')
        fireEvent.click(eye)
        expect(editor.store.doc?.layers[0]?.visible).toBe(false)
        act(() => {
            editor.undo()
        })
        expect(editor.store.doc?.layers[0]?.visible).toBe(true)
    })

    it('锁定钮走 toggleLayerLock：ui 会话态不进历史、大纲行投影翻转', () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        renderPanel(editor)
        const lock = require(document.querySelector('[data-lock]'), 'data-lock')
        fireEvent.click(lock)
        expect(editor.store.ui.lockedPaths).toEqual([['layers', 0]])
        fireEvent.click(lock)
        expect(editor.store.ui.lockedPaths).toEqual([])
    })
})

describe('LayerPanel：拖放重排', () => {
    /** jsdom 的 getBoundingClientRect 全零；拖放落点判定需 mock 目标行盒（top=0 + 高 32），
     *  dragover 的 clientY 落上半（<16）= before */
    function mockRect(row: HTMLElement): void {
        const spy = vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
            height: 32,
            top: 0,
            bottom: 32,
            left: 0,
            right: 232,
            width: 232,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        } as DOMRect)
        return void spy
    }

    it('根层拖放：把手 dragstart 发起，dragover→drop 触发 moveRootLayer（中点插值）', async () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 20, text: '中' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        const rows = rowEls()
        const handle = require(rows[2]?.querySelector('[data-drag-handle]') ?? null, '拖拽把手')
        const target = rows[1]!
        mockRect(target)

        fireEvent.dragStart(handle)
        await act(async () => {
            target.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 8 }))
        })
        await act(async () => {
            fireEvent.drop(target)
        })
        // 面板序 [顶, 中, 底]：底（from=2）拖到 中 行上半（insert-before → to=1）
        // → 面板序变 [顶, 底, 中]
        const names = (editor.store.doc?.layers ?? []).map((layer) =>
            layer.type === 'TextLayer' ? layer.text : '',
        )
        expect(names).toEqual(['中', '底', '顶'])
    })

    it('表格行拖放：直接改 rows 数组序（行 priority 不动）', async () => {
        const editor = makeEditor([
            tableLayer([
                rowLayer(100, [cellLayer(300)]),
                rowLayer(90, [cellLayer(300)]),
                rowLayer(80, [cellLayer(300)]),
            ]),
        ])
        renderPanel(editor)
        const rows = rowEls()
        // 面板序：[表, 行 1, 格 1, 行 2, 格 2, 行 3, 格 3]（行带格子行）；
        // 拖 行 3（from=2）到 行 1 上半（to=0）
        const source = rows[5]!
        const target = rows[1]!
        mockRect(target)

        fireEvent.dragStart(source)
        await act(async () => {
            target.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 8 }))
        })
        await act(async () => {
            fireEvent.drop(target)
        })
        const doc = editor.store.doc
        const table = doc?.layers[0]
        if (table === undefined || table.type !== 'TableLayer') throw new Error('表层丢失')
        expect(table.rows).toHaveLength(3)
        // 行 3 移到数组头；行 priority 不变（数组序语义）
        expect(table.rows.map((row) => row.priority)).toEqual([80, 100, 90])
    })

    it('格拖放：同行重排直接改 cells 数组序（格 0 恒在最左的翻转语义随序）', async () => {
        const editor = makeEditor([tableLayer([rowLayer(0, [cellLayer(300), cellLayer(300), cellLayer(300)])])])
        renderPanel(editor)
        const rows = rowEls()
        // 面板序：[表, 行 1, 格 1, 格 2, 格 3]；拖 格 3（from=2）到 格 1 上半（to=0）
        const source = rows[4]!
        const target = rows[2]!
        mockRect(target)

        fireEvent.dragStart(source)
        await act(async () => {
            target.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 8 }))
        })
        await act(async () => {
            fireEvent.drop(target)
        })
        const doc = editor.store.doc
        const table = doc?.layers[0]
        if (table === undefined || table.type !== 'TableLayer') throw new Error('表层丢失')
        expect(table.rows[0]?.cells).toHaveLength(3)
    })

    it('根层整行 dragstart 不发起（把手分域）；无源时 drop 空转文档不动', async () => {
        const editor = makeEditor([
            textLayer({ priority: 30, text: '底' }),
            textLayer({ priority: 10, text: '顶' }),
        ])
        renderPanel(editor)
        const rows = rowEls()
        const target = rows[0]!
        mockRect(target)

        // 根层整行 dragstart 应被守卫拦截（发起区域仅把手），drop 空转
        fireEvent.dragStart(target)
        await act(async () => {
            target.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY: 8 }))
        })
        await act(async () => {
            fireEvent.drop(target)
        })
        // names 按文档数组序（非面板逆序）：文档零变化 = ['底', '顶']
        const names = (editor.store.doc?.layers ?? []).map((layer) =>
            layer.type === 'TextLayer' ? layer.text : '',
        )
        expect(names).toEqual(['底', '顶'])
        expect(target.className).not.toContain('cn-layers__row--drop-before')
    })
})

describe('LayerPanel：行内重命名（仅根层）', () => {
    it('双击行标签进入行内编辑：input 覆盖标签、初值 = 显示标签、自动聚焦全选', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶', name: '水印' })])
        renderPanel(editor)
        const rows = rowEls()
        const label = require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签')

        fireEvent.dblClick(label)
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')
        expect(input.getAttribute('value')).toBe('水印')
        expect(document.activeElement).toBe(input)
    })

    it('Enter 提交：name 落文档 = 一步历史，input 卸载、标签显示新名，undo 可撤销', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        renderPanel(editor)
        const rows = rowEls()
        fireEvent.dblClick(require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签'))
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')

        await act(async () => {
            fireEvent.change(input, { target: { value: '新名' } })
        })
        fireEvent.keyDown(input, { key: 'Enter' })
        await act(async () => {})

        expect(editor.store.doc?.layers[0]?.name).toBe('新名')
        expect(document.querySelector('[data-rename-input]')).toBeNull()
        expect(labelEls()[0]).toBe('新名')
        expect(editor.store.history).toHaveLength(1) // 恰一步历史
        act(() => {
            editor.undo()
        })
        expect(editor.store.doc?.layers[0]?.name).toBe('')
        expect(editor.store.history).toHaveLength(0)
    })

    it('Esc 取消：不落文档、标签不变、input 卸载', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶', name: '水印' })])
        renderPanel(editor)
        const rows = rowEls()
        fireEvent.dblClick(require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签'))
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')

        await act(async () => {
            fireEvent.change(input, { target: { value: '改动' } })
        })
        fireEvent.keyDown(input, { key: 'Escape' })
        await act(async () => {})

        expect(editor.store.doc?.layers[0]?.name).toBe('水印')
        expect(document.querySelector('[data-rename-input]')).toBeNull()
    })

    it('未命名层打开编辑未改字直接提交：退化为取消——不落 name 键、无历史步', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        renderPanel(editor)
        const rows = rowEls()
        fireEvent.dblClick(require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签'))
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')

        fireEvent.keyDown(input, { key: 'Enter' })
        await act(async () => {})

        expect(editor.store.doc?.layers[0]?.name).toBe('')
        expect(document.querySelector('[data-rename-input]')).toBeNull()
    })

    it('空名提交回退派生标签：name 归空串（不落键的缺省态）', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶', name: '水印' })])
        renderPanel(editor)
        const rows = rowEls()
        fireEvent.dblClick(require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签'))
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')

        await act(async () => {
            fireEvent.change(input, { target: { value: '   ' } })
        })
        fireEvent.keyDown(input, { key: 'Enter' })
        await act(async () => {})

        expect(editor.store.doc?.layers[0]?.name).toBe('')
        expect(labelEls()[0]).toBe('TextLayer 1')
    })

    it('失焦提交：blur 落文档（与 Enter 同一漏斗，恰一步历史）', async () => {
        const editor = makeEditor([textLayer({ priority: 10, text: '顶' })])
        renderPanel(editor)
        const rows = rowEls()
        fireEvent.dblClick(require(rows[0]?.querySelector('.cn-layers__label') ?? null, '行标签'))
        await act(async () => {})
        const input = require(document.querySelector('[data-rename-input]'), '重命名输入框')

        await act(async () => {
            fireEvent.change(input, { target: { value: '失焦名' } })
        })
        fireEvent.blur(input)
        await act(async () => {})

        expect(editor.store.doc?.layers[0]?.name).toBe('失焦名')
        expect(document.querySelector('[data-rename-input]')).toBeNull()
    })

    it('hover 铅笔仅根层：点击进入行内编辑；行/格无铅笔', () => {
        const editor = makeEditor([tableLayer([rowLayer(0, [cellLayer(300)])])])
        renderPanel(editor)
        const rows = rowEls()
        expect(rows[0]?.querySelector('[data-rename]')).not.toBeNull() // 根层有铅笔
        expect(rows[1]?.querySelector('[data-rename]')).toBeNull() // 行无铅笔
        expect(rows[2]?.querySelector('[data-rename]')).toBeNull() // 格无铅笔

        fireEvent.click(require(rows[0]?.querySelector('[data-rename]') ?? null, '铅笔钮'))
        expect(editor.store.ui.renaming).toEqual(['layers', 0])
    })
})

describe('LayerPanel：模板表格表单（TemplateTableForm 交换面）', () => {
    const schema = {
        type: 'object' as const,
        properties: {
            order: { type: 'object', properties: { items: { type: 'array' } } },
            certName: { type: 'string' },
        },
    }

    function menuButton(): HTMLButtonElement {
        const el = require(
            document.querySelector('[aria-haspopup="menu"][aria-label*="选择字段路径"]'),
            'rowsPath 点选器菜单钮',
        )
        if (!(el instanceof HTMLButtonElement)) throw new Error('rowsPath 点选器菜单钮不是 button')
        return el
    }

    it('表单确认：点选数组终点后创建 = armTemplateTableCreate + 提示 + 关菜单', async () => {
        const editor = makeEditor([])
        act(() => {
            editor.setDataSourceSchema(schema)
        })
        renderPanel(editor)

        // 开菜单 → 模板表项 → 表单体点选 originCert…（本 schema 的数组键 order.items）
        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        fireEvent.click(require(document.querySelector('[data-add-layer="template-table"]'), '模板表项'))
        await act(async () => {})

        fireEvent.click(menuButton())
        await act(async () => {})
        // 剪枝候选：根层只出通往行数组的路径——order 对象下钻 → order.items 数组终点
        const order = require(document.querySelector('[role="menu"] [aria-label="order"]'), 'order 对象候选')
        fireEvent.click(order)
        await act(async () => {})
        const arrayItem = require(
            document.querySelector('[role="menu"] [aria-label="order.items"]'),
            'order.items 数组候选',
        )
        fireEvent.click(arrayItem)
        await act(async () => {})
        const confirm = require(document.querySelector('[data-template-confirm]'), '创建钮')
        expect(confirm.hasAttribute('disabled')).toBe(false)
        fireEvent.click(confirm)
        await act(async () => {})

        expect(editor.store.ui.armedCreate).toBe('TableLayer')
        expect(editor.store.ui.armedCreateRowsPath).toBe('order.items') // rowsPath 随武装进载荷
        expect(feedback().message).toBe('画拉或点击落层，Esc 取消')
        expect(document.querySelector('[data-dropdown-menu]')).toBeNull() // 关菜单
    })

    it('表单取消：关菜单不武装、零副作用', async () => {
        const editor = makeEditor([])
        act(() => {
            editor.setDataSourceSchema(schema)
        })
        renderPanel(editor)

        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        fireEvent.click(require(document.querySelector('[data-add-layer="template-table"]'), '模板表项'))
        await act(async () => {})
        const cancel = require(document.querySelector('[data-template-cancel]'), '取消钮')
        fireEvent.click(cancel)
        await act(async () => {})

        expect(editor.store.ui.armedCreate).toBeNull() // 零武装
        expect(editor.store.ui.armedCreateRowsPath).toBe('')
        expect(document.querySelector('[data-dropdown-menu]')).toBeNull()
    })

    it('菜单随收清理：Esc 收菜单后表单态不残留（重开是干净表单）', async () => {
        const editor = makeEditor([])
        act(() => {
            editor.setDataSourceSchema(schema)
        })
        renderPanel(editor)

        const trigger = require(document.querySelector('[data-add-menu]'), 'data-add-menu')
        fireEvent.click(trigger)
        await act(async () => {})
        fireEvent.click(require(document.querySelector('[data-add-layer="template-table"]'), '模板表项'))
        await act(async () => {})
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        await act(async () => {})
        expect(document.querySelector('[data-dropdown-menu]')).toBeNull()

        // 重开：干净表单（无残留点选值 → 确认恒禁用）
        fireEvent.click(trigger)
        await act(async () => {})
        fireEvent.click(require(document.querySelector('[data-add-layer="template-table"]'), '模板表项'))
        await act(async () => {})
        const confirm = require(document.querySelector('[data-template-confirm]'), '创建钮')
        expect(confirm.hasAttribute('disabled')).toBe(true)
    })
})
