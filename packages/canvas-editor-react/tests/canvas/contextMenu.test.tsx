// @vitest-environment jsdom
/**
 * ContextMenu + AlignFloatBar（react 移植，工票 20261201-fee5）——vue 包
 * contextMenu.mount.test.ts 与 alignFloatBar.mount.test.ts 的行为子集移植：
 * - ContextMenu：openAt 视口坐标定位与近缘钳位；close 关闭；可用态按选中路径裁剪
 *   （根层/行/格/无选择四态）；动作分发（删除/副本/置顶置底/前移后移）并关菜单；
 *   显示/隐藏翻转；锁定删除置灰；样式复制/粘贴（槽态打开重算）；转为模板表门态
 *   （D1 未绑 schema 置灰）+ 轻表单点选直转；转为画布背景（条件内可用/置灰分轨/
 *   非图片不出现）；禁用项零副作用；
 * - AlignFloatBar：常显三段 10 键、逐键 data-align-* 钩子、未选中置灰禁用（点击
 *   空转）、十键逐一对位（corner 系带缺省边距 40）、真实接线贴角公式落地。
 *
 * jsdom 无布局：宿主尺寸属性桩、菜单尺寸 getBoundingClientRect 桩（钳位数学可验）。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, createRef } from 'react'

import {
    ALIGN_CORNER_MARGIN_PX,
    EditorSession,
    type FrameScheduler,
    type Layer,
} from '@hankchen/canvas-editor'

import {
    AlignFloatBar,
} from '../../src/canvas/AlignFloatBar'
import { ContextMenu, type ContextMenuHandle } from '../../src/canvas/ContextMenu'
import { baseImageLayer, cellLayer, rowLayer, tableLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

/** 载荷形态 schema（rowsPath 门态/轻表单面）：items 行数组终点、orderNo 标量 */
const RAW_SCHEMA = {
    type: 'object',
    properties: {
        orderNo: { type: 'string' },
        order: {
            type: 'object',
            properties: {
                items: {
                    type: 'array',
                    items: { type: 'object', properties: { name: { type: 'string' } } },
                },
            },
        },
    },
}

function makeEditor(layers: readonly Layer[]): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [...layers] })
    return editor
}

// jsdom 无布局：宿主尺寸用属性桩、菜单尺寸用 getBoundingClientRect 桩（钳位数学可验）
const HOST_WIDTH = 800
const HOST_HEIGHT = 600
const MENU_WIDTH = 140
const MENU_HEIGHT = 130

beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        () =>
            ({
                width: MENU_WIDTH,
                height: MENU_HEIGHT,
                top: 0,
                left: 0,
                right: MENU_WIDTH,
                bottom: MENU_HEIGHT,
                x: 0,
                y: 0,
                toJSON: () => ({}),
            }) as DOMRect,
    )
})

interface MountedMenu {
    editor: EditorSession
    handle: ContextMenuHandle
    container: HTMLElement
    items: () => HTMLElement[]
    item: (key: string) => HTMLElement | null
    openAt: (x: number, y: number) => void
    close: () => void
}

function mountMenu(editor: EditorSession): MountedMenu {
    const handle = createRef<ContextMenuHandle>()
    const container = document.createElement('div')
    document.body.appendChild(container)
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: HOST_WIDTH })
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: HOST_HEIGHT })
    act(() => {
        render(createElement(ContextMenu, { editor, ref: handle }), { container })
    })
    const item = (key: string) => container.querySelector<HTMLElement>(`.cn-context-menu__item--${key}`)
    return {
        editor,
        handle: handle.current!,
        container,
        items: () => [...container.querySelectorAll<HTMLElement>('.cn-context-menu__item')],
        item,
        openAt: (x: number, y: number) => {
            act(() => {
                handle.current!.openAt(x, y)
            })
        },
        close: () => {
            act(() => {
                handle.current!.close()
            })
        },
    }
}

/** 设样式槽间接桩：canCopyStyle/canPasteStyle 内核口（剪贴板态非 store 态） */
function stubStyleClipboard(editor: EditorSession, hasStyle: boolean): void {
    vi.spyOn(editor, 'canCopyStyle', 'get').mockReturnValue(true)
    vi.spyOn(editor, 'canPasteStyle', 'get').mockReturnValue(hasStyle)
}

afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
})

describe('ContextMenu：定位与钳位', () => {
    it('openAt 以视口坐标定位（style left/top 直用）', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        mounted.openAt(120, 90)
        const root = mounted.container.querySelector('.cn-context-menu') as HTMLElement
        expect(root.style.left).toBe('120px')
        expect(root.style.top).toBe('90px')
    })

    it('近右下边缘打开时钳位进宿主边界', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        mounted.openAt(780, 560)
        const root = mounted.container.querySelector('.cn-context-menu') as HTMLElement
        // maxX = 800 − 140 − 2 = 658、maxY = 600 − 130 − 2 = 468
        expect(root.style.left).toBe('658px')
        expect(root.style.top).toBe('468px')
    })

    it('close 关闭菜单', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        mounted.openAt(50, 50)
        expect(mounted.container.querySelector('.cn-context-menu')).not.toBeNull()
        mounted.close()
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })
})

describe('ContextMenu：可用态裁剪（v1 单选 + 根层语义）', () => {
    it('根层文本层：粘贴样式因槽空置灰（复制样式非根同门不禁用）；无选择全禁', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)

        expect(mounted.item('paste-style')!.hasAttribute('disabled')).toBe(true)
        expect(mounted.item('paste-style')!.getAttribute('title')).toBeTruthy()
        expect(mounted.item('delete')!.hasAttribute('disabled')).toBe(false)
        expect(mounted.item('duplicate')!.hasAttribute('disabled')).toBe(false)
        expect(mounted.item('front')!.hasAttribute('disabled')).toBe(false)
        // 转为画布背景（非图片）/模板表转换（非表格）不出现
        expect(mounted.item('to-background')).toBeNull()
        expect(mounted.item('to-template')).toBeNull()
        // 12 项基准：显示/副本/复制样式/粘贴样式/前移/后移/置顶/置底/删除
        expect(mounted.items().map((el) => el.textContent)).toEqual([
            '隐藏',
            '创建副本',
            '复制样式',
            '粘贴样式',
            '前移一层',
            '后移一层',
            '置顶',
            '置底',
            '删除',
        ])

        // 无选择：全部禁用
        mounted.close()
        act(() => {
            editor.setSelection(null)
        })
        mounted.openAt(50, 50)
        expect(mounted.items().every((el) => el.hasAttribute('disabled'))).toBe(true)
    })

    it('表格行：删除可用，显示/隐藏/副本/置顶/置底禁用；转换项按所属表出现', () => {
        const editor = makeEditor([tableLayer([rowLayer([cellLayer(textLayer())])])])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0, 'rows', 0])
        })
        mounted.openAt(50, 50)

        expect(mounted.item('delete')!.hasAttribute('disabled')).toBe(false)
        expect(mounted.item('visibility')!.hasAttribute('disabled')).toBe(true)
        expect(mounted.item('duplicate')!.hasAttribute('disabled')).toBe(true)
        expect(mounted.item('front')!.hasAttribute('disabled')).toBe(true)
        // 行选择：转为模板表项按所属表出现（D1 门——测试未绑 schema 置灰）
        expect(mounted.item('to-template')).not.toBeNull()
        expect(mounted.item('to-template')!.hasAttribute('disabled')).toBe(true)
        expect(mounted.item('to-template')!.getAttribute('title')).toBe('先绑定数据源')
    })

    it('模板表态：转回普通表项出现（互斥显隐）', () => {
        const editor = makeEditor([
            tableLayer([rowLayer([cellLayer(textLayer())])], {
                rowsPath: 'order.items',
                shape: { width: 320, height: 120 },
                template: null as never,
            }),
        ])
        // kernel 侧构造模板态：经 convertTableToTemplate 直转（管线同门）
        editor.setDataSourceSchema(RAW_SCHEMA)
        const mounted = mountMenu(editor)
        act(() => {
            editor.convertTableToTemplate(['layers', 0], 'order.items')
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('to-rows')).not.toBeNull()
        expect(mounted.item('to-template')).toBeNull()
    })
})

describe('ContextMenu：动作执行', () => {
    it('删除：执行 deleteLayer 并关闭菜单', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        act(() => {
            fireEvent.click(mounted.item('delete')!)
        })
        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })

    it('副本：执行 duplicateSelection 并关闭', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        act(() => {
            fireEvent.click(mounted.item('duplicate')!)
        })
        expect(editor.store.doc!.layers).toHaveLength(2)
        expect(editor.store.ui.selection).toEqual(['layers', 1])
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })

    it('置顶/置底：重排根层；前移一层/后移一层：单格重排', () => {
        const editor = makeEditor([textLayer({ priority: 10 }), textLayer({ priority: 20 })])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        act(() => {
            fireEvent.click(mounted.item('front')!)
        })
        // 置顶：层 0 优先级抬到最高（priority 中点语义）
        const doc = editor.store.doc!
        expect(doc.layers.every((l) => (l.priority ?? 0) <= doc.layers[0]!.priority)).toBe(true)

        mounted.openAt(50, 50)
        act(() => {
            fireEvent.click(mounted.item('backward')!)
        })
        // 后移一层：与相邻层交换
        expect(editor.store.history.length).toBeGreaterThanOrEqual(2)
    })

    it('禁用项点击不产生副作用', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        mounted.openAt(50, 50) // 无选择：全禁
        const before = editor.store.history.length
        act(() => {
            fireEvent.click(mounted.item('delete')!)
        })
        expect(editor.store.history.length).toBe(before)
        expect(editor.store.doc!.layers).toHaveLength(1)
    })
})

describe('ContextMenu：显示/隐藏', () => {
    it('可见根层：菜单项「隐藏」→ toggleLayerVisibility 并关闭；隐藏态重开标签翻转「显示」', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('visibility')!.textContent).toBe('隐藏')
        act(() => {
            fireEvent.click(mounted.item('visibility')!)
        })
        expect(editor.store.doc!.layers[0]!.visible).toBe(false)
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()

        // 隐藏态重开：标签翻转为「显示」（点击恢复）
        mounted.openAt(50, 50)
        expect(mounted.item('visibility')!.textContent).toBe('显示')
        act(() => {
            fireEvent.click(mounted.item('visibility')!)
        })
        expect(editor.store.doc!.layers[0]!.visible).toBe(true)
    })
})

describe('ContextMenu：锁定层删除项置灰', () => {
    it('锁定根层选中：删除项 disabled + title 说明，解锁恢复', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.toggleLayerLock(['layers', 0])
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('delete')!.hasAttribute('disabled')).toBe(true)
        expect(mounted.item('delete')!.getAttribute('title')).toContain('图层已锁定')

        act(() => {
            editor.toggleLayerLock(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('delete')!.hasAttribute('disabled')).toBe(false)
    })
})

describe('ContextMenu：样式复制/粘贴', () => {
    it('复制样式：点击分发内核 copyStyle（填槽、不进历史）并关闭菜单', () => {
        const editor = makeEditor([textLayer()])
        stubStyleClipboard(editor, false)
        const copySpy = vi.spyOn(editor, 'copyStyle')
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('copy-style')!.hasAttribute('disabled')).toBe(false)
        act(() => {
            fireEvent.click(mounted.item('copy-style')!)
        })
        expect(copySpy).toHaveBeenCalledWith(['layers', 0])
        expect(editor.store.history).toHaveLength(0) // 剪贴板态不进历史
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })

    it('粘贴样式：槽空置灰，槽填充后重开菜单转可用（打开时重算兜底）', () => {
        const editor = makeEditor([textLayer(), textLayer({ fontSize: 24, fontColor: '#ff0000' })])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
            editor.copyStyle(['layers', 1])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('paste-style')!.hasAttribute('disabled')).toBe(false)

        act(() => {
            fireEvent.click(mounted.item('paste-style')!)
        })
        expect(editor.store.doc!.layers[0]).toMatchObject({ fontSize: 24, fontColor: '#ff0000' })
        expect(editor.store.history).toHaveLength(1)
    })
})

describe('ContextMenu：转为模板表门态与轻表单点选', () => {
    const tableDoc = (): Layer[] => [tableLayer([rowLayer([cellLayer(textLayer({ text: '甲' }))]), rowLayer([cellLayer(textLayer({ text: '乙' }))])])]

    it('已绑 schema：门开可用；轻表单未选确认禁用、点选数组终点确认直转', () => {
        const editor = makeEditor(tableDoc())
        editor.setDataSourceSchema(RAW_SCHEMA)
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        const toTemplate = mounted.item('to-template')!
        expect(toTemplate.hasAttribute('disabled')).toBe(false)

        act(() => {
            fireEvent.click(toTemplate)
        })
        // keepsOpen：切到轻表单视图（确认/取消两钮）
        expect(mounted.container.querySelector('.cn-context-menu__form')).not.toBeNull()
        const confirm = mounted.container.querySelector<HTMLButtonElement>('.cn-context-menu__item--confirm')!
        expect(confirm.hasAttribute('disabled')).toBe(true) // 未选禁用（D3）

        // 级联点选（恒根起点 + 剪枝：orderNo 标量不出候选，头层只余通往行数组的
        // 路径）——浮层 portal 到 body：toggle → 点 order → 点 order.items（数组
        // 终点激活提交）
        act(() => {
            fireEvent.click(document.body.querySelector('.cn-pathpicker__toggle')!)
        })
        const options = () => [...document.body.querySelectorAll<HTMLElement>('.cn-pathpicker__option')]
        expect(options().map((o) => o.querySelector('.cn-pathpicker__segment')?.textContent)).toEqual(['order'])
        act(() => {
            fireEvent.click(options()[0]!)
        })
        act(() => {
            fireEvent.click(options()[0]!) // order.items（数组终点）
        })
        expect(document.body.querySelector('.cn-pathpicker__value')!.textContent).toBe('order.items')

        const confirmAfter = mounted.container.querySelector<HTMLButtonElement>('.cn-context-menu__item--confirm')!
        expect(confirmAfter.hasAttribute('disabled')).toBe(false)
        act(() => {
            fireEvent.click(confirmAfter)
        })
        const layer = editor.store.doc!.layers[0]!
        expect(layer.type === 'TableLayer' && layer.template !== null).toBe(true)
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })
})

describe('ContextMenu：转为画布背景', () => {
    it('条件内：项出现且可用，点击转换 + 关菜单（背景写入、图层删除、一步历史）', () => {
        const editor = makeEditor([baseImageLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        const toBackground = mounted.item('to-background')!
        expect(toBackground).not.toBeNull()
        expect(toBackground.hasAttribute('disabled')).toBe(false)

        act(() => {
            fireEvent.click(toBackground)
        })
        expect(editor.store.doc!.background).not.toBeNull()
        expect(editor.store.doc!.layers).toHaveLength(0)
        expect(editor.store.history).toHaveLength(1)
        expect(mounted.container.querySelector('.cn-context-menu')).toBeNull()
    })

    it('非图片层选择：项不出现（转换项按类型显隐）', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountMenu(editor)
        act(() => {
            editor.setSelection(['layers', 0])
        })
        mounted.openAt(50, 50)
        expect(mounted.item('to-background')).toBeNull()
    })
})

// ---- AlignFloatBar ----

const MODES_IN_ORDER = [
    'h-center',
    'v-center',
    'left',
    'right',
    'top',
    'bottom',
    'corner-tl',
    'corner-tr',
    'corner-bl',
    'corner-br',
] as const

function mountBar(editor: EditorSession) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
        render(createElement(AlignFloatBar, { editor }), { container })
    })
    return {
        container,
        root: container.querySelector('[data-align-float]') as HTMLElement,
        keys: () => [...container.querySelectorAll<HTMLElement>('button.cn-align-float__key')],
        key: (mode: string) => container.querySelector<HTMLElement>(`[data-align-${mode}]`)!,
    }
}

const click = (el: HTMLElement): void => {
    act(() => {
        fireEvent.click(el)
    })
}

describe('AlignFloatBar：存在性与分组', () => {
    it('未选中也渲染：三段 10 键、段间分隔线两条、逐键钩子按组序排列', () => {
        const editor = makeEditor([textLayer()])
        const mounted = mountBar(editor)
        const groups = [...mounted.container.querySelectorAll('.cn-align-float__group')]
        expect(groups).toHaveLength(3)
        expect(groups.map((g) => g.querySelectorAll('button').length)).toEqual([2, 4, 4])
        expect(mounted.container.querySelectorAll('.cn-align-float__divider')).toHaveLength(2)
        expect(mounted.keys()).toHaveLength(10)

        const modes = mounted.keys().map((b) => MODES_IN_ORDER.find((m) => b.getAttribute(`data-align-${m}`) !== null) ?? 'missing-hook')
        expect(modes).toEqual([...MODES_IN_ORDER])
        for (const button of mounted.keys()) {
            expect(button.getAttribute('title')).toBeTruthy()
            expect(button.getAttribute('aria-label')).toBeTruthy()
        }
    })
})

describe('AlignFloatBar：未选中置灰禁用', () => {
    it('未选中：全部键 disabled + 根 aria-disabled，点击不动作；选中后恢复可用', () => {
        const editor = makeEditor([textLayer()])
        const spy = vi.spyOn(editor, 'alignToCanvas')
        const mounted = mountBar(editor)
        expect(mounted.root.getAttribute('aria-disabled')).toBe('true')
        expect(mounted.keys().every((b) => b.hasAttribute('disabled'))).toBe(true)
        // dispatchEvent 直接派发（越过 disabled 的激活行为拦截）——组件内仍须空转
        click(mounted.key('left'))
        expect(spy).not.toHaveBeenCalled()

        act(() => {
            editor.setSelection(['layers', 0])
        })
        expect(mounted.root.getAttribute('aria-disabled')).toBeNull()
        expect(mounted.keys().every((b) => !b.hasAttribute('disabled'))).toBe(true)
    })
})

describe('AlignFloatBar：点击直调内核 action', () => {
    it('十键逐一对位：mode 正确，corner 系带缺省边距 40', () => {
        const editor = makeEditor([textLayer()])
        act(() => {
            editor.setSelection(['layers', 0])
        })
        const spy = vi.spyOn(editor, 'alignToCanvas')
        const mounted = mountBar(editor)
        for (const mode of MODES_IN_ORDER) {
            spy.mockClear()
            click(mounted.key(mode))
            expect(spy).toHaveBeenCalledTimes(1)
            if (mode.startsWith('corner-')) {
                expect(spy).toHaveBeenCalledWith(['layers', 0], mode, { margin: ALIGN_CORNER_MARGIN_PX })
            } else {
                expect(spy).toHaveBeenCalledWith(['layers', 0], mode)
            }
        }
    })

    it('真实接线：贴右上后盒坐标 = 右距 40 / 上距 40（内核公式落地）', () => {
        const editor = makeEditor([textLayer()])
        act(() => {
            editor.setSelection(['layers', 0])
        })
        const mounted = mountBar(editor)
        click(mounted.key('corner-tr'))
        // 缺省夹具盒 100×50：x = 800−100−40、y = 40
        expect(editor.layerBoxAt(['layers', 0])).toMatchObject({ x: 660, y: 40 })
    })
})
