// @vitest-environment jsdom
/**
 * EditOverlayToolbar（react 移植，工票 20261201-fee5）——vue 包
 * editOverlayToolbar.mount.test.ts 的组件级行为移植（写入语义/合并语义/目标防
 * 误报在 overlay 集成侧已覆盖）：
 * - 零状态呈现件：五组样式段显示值全部来自 props，写入上抛 onStyleWrite；
 * - 内容类型下拉：触发钮显示当前态、菜单当前项打勾、点选上抛 onModeChange、
 *   重复选当前值不上报；
 * - 对齐两下拉：菜单当前项 aria-checked、点选上抛 align final 收口、重复选当前
 *   值零上报；
 * - 自动换行开关：aria-pressed 随 props、点击上抛 autowrap final；
 * - 字体下拉：内置默认 + 清单条目 + 清单外当前引用；change 写 font final；
 * - 字号步进：+/- live 合并（final=false）、input live、change 收口（final=true）、
 *   非法中间态不提交、下限钳 1。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ComponentProps } from 'react'

import { FONT_PICKER_KEY, type FontPickerContext } from '../../src/shared/fontPicker'
import { EditOverlayToolbar } from '../../src/canvas/EditOverlayToolbar'

afterEach(() => cleanup())

const baseProps = {
    mode: 'static' as const,
    font: '',
    fontSize: 16,
    fontColor: '#111827',
    horizontalAlign: 'left' as const,
    verticalAlign: 'top' as const,
    autowrap: false,
}

type ToolbarProps = Omit<ComponentProps<typeof EditOverlayToolbar>, 'onModeChange' | 'onStyleWrite'>

function mountToolbar(overrides: Partial<ToolbarProps> = {}, picker: FontPickerContext | null = null) {
    const onModeChange = vi.fn()
    const onStyleWrite = vi.fn()
    const props = { ...baseProps, ...overrides }
    const view = render(
        createElement(
            FONT_PICKER_KEY.Provider,
            { value: picker },
            createElement(EditOverlayToolbar, {
                ...props,
                onModeChange,
                onStyleWrite,
            }),
        ),
    )
    const root = view.container.querySelector<HTMLElement>('[data-edit-toolbar]')!
    /** 重渲染（真实链路：live 写落文档 → 父级投影新 props——受控值随文档走） */
    const rerender = (next: Partial<ToolbarProps>): void => {
        view.rerender(
            createElement(
                FONT_PICKER_KEY.Provider,
                { value: picker },
                createElement(EditOverlayToolbar, {
                    ...baseProps,
                    ...props,
                    ...next,
                    onModeChange,
                    onStyleWrite,
                }),
            ),
        )
    }
    return { onModeChange, onStyleWrite, root, view, rerender }
}

/** 打开下拉菜单（触发钮 click；菜单为 portal 外的兄弟层，容器查询取菜单根） */
function openMenu(root: HTMLElement, triggerSelector: string): HTMLElement {
    const trigger = root.querySelector<HTMLElement>(triggerSelector)!
    act(() => {
        fireEvent.click(trigger)
    })
    return root.querySelector<HTMLElement>('[data-dropdown-menu]')!
}

describe('内容类型下拉：仅翻会话标志的上抛面', () => {
    it('触发钮显示当前态文字；菜单两条纯文字项、当前项打勾（data-pill-* 挂菜单项）', () => {
        const { root } = mountToolbar({ mode: 'expression' })
        const trigger = root.querySelector<HTMLElement>('[data-content-pill] [aria-haspopup="menu"]')!
        expect(trigger.textContent).toContain('表达式')

        const menu = openMenu(root, '[data-content-pill] [aria-haspopup="menu"]')
        const staticItem = menu.querySelector<HTMLElement>('[data-pill-static]')!
        const exprItem = menu.querySelector<HTMLElement>('[data-pill-expression]')!
        expect(staticItem.textContent).toContain('静态')
        expect(staticItem.getAttribute('aria-checked')).toBe('false')
        expect(exprItem.getAttribute('aria-checked')).toBe('true')
    })

    it('点另一态上抛 onModeChange；点当前态零上报（零历史步守卫）', () => {
        const { root, onModeChange } = mountToolbar({ mode: 'static' })
        const menu = openMenu(root, '[data-content-pill] [aria-haspopup="menu"]')

        act(() => {
            fireEvent.click(menu.querySelector<HTMLElement>('[data-pill-static]')!)
        })
        expect(onModeChange).not.toHaveBeenCalled()

        // 点当前态即收菜单（分发即收）——再点另一态前重开
        const reopened = openMenu(root, '[data-content-pill] [aria-haspopup="menu"]')
        act(() => {
            fireEvent.click(reopened.querySelector<HTMLElement>('[data-pill-expression]')!)
        })
        expect(onModeChange).toHaveBeenCalledTimes(1)
        expect(onModeChange).toHaveBeenCalledWith('expression')
    })
})

describe('对齐两下拉：final 收口一步与重复选零上报', () => {
    it('水平对齐菜单当前项打勾；点新值上抛 align.horizontal final；重复选当前值零上报', () => {
        const { root, onStyleWrite } = mountToolbar({ horizontalAlign: 'center' })
        const menu = openMenu(root, '[data-toolbar-align-horizontal]')
        expect(menu.querySelector<HTMLElement>('[data-align-h="center"]')!.getAttribute('aria-checked')).toBe('true')

        act(() => {
            fireEvent.click(menu.querySelector<HTMLElement>('[data-align-h="center"]')!)
        })
        expect(onStyleWrite).not.toHaveBeenCalled()

        // 点当前值即收菜单（分发即收）——再点新值前重开
        const reopened = openMenu(root, '[data-toolbar-align-horizontal]')
        act(() => {
            fireEvent.click(reopened.querySelector<HTMLElement>('[data-align-h="left"]')!)
        })
        expect(onStyleWrite).toHaveBeenCalledTimes(1)
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['align', 'horizontal'], value: 'left', final: true })
    })

    it('垂直对齐菜单上抛 align.vertical final；触发钮 aria-expanded 随开合', () => {
        const { root, onStyleWrite } = mountToolbar({ verticalAlign: 'bottom' })
        const trigger = root.querySelector<HTMLElement>('[data-toolbar-align-vertical]')!
        act(() => {
            fireEvent.click(trigger)
        })
        expect(trigger.getAttribute('aria-expanded')).toBe('true')

        const menu = root.querySelector('[data-dropdown-menu]')!
        act(() => {
            fireEvent.click(menu.querySelector<HTMLElement>('[data-align-v="top"]')!)
        })
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['align', 'vertical'], value: 'top', final: true })
    })
})

describe('自动换行开关与字号步进', () => {
    it('自动换行：aria-pressed 随 props，点击上抛 autowrap final', () => {
        const { root, onStyleWrite } = mountToolbar({ autowrap: false })
        const toggle = root.querySelector<HTMLElement>('[data-toolbar-autowrap]')!
        expect(toggle.getAttribute('aria-pressed')).toBe('false')

        act(() => {
            fireEvent.click(toggle)
        })
        expect(onStyleWrite).toHaveBeenCalledTimes(1)
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['autowrap'], value: true, final: true })
    })

    it('字号步进 +/−：live 合并上抛（final=false），编辑读数跟随 props', () => {
        const { root, onStyleWrite } = mountToolbar({ fontSize: 16 })

        act(() => {
            fireEvent.click(root.querySelector<HTMLElement>('[data-toolbar-font-size-inc]')!)
        })
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['fontSize'], value: 17, final: false })

        act(() => {
            fireEvent.click(root.querySelector<HTMLElement>('[data-toolbar-font-size-dec]')!)
        })
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['fontSize'], value: 15, final: false })
    })

    it('字号输入：live 合并（React onChange = input 缝）、blur 收口（final=true）；非法中间态不提交、下限钳 1', () => {
        // React 受控输入有值去重 + tracker 劫持：设值须经 RTL target-init（原生
        // setter 旁路），收口缝走 blur（真实用户 blur 路径，与 change 双发幂等同门）
        const { root, onStyleWrite, rerender } = mountToolbar({ fontSize: 16 })
        const input = root.querySelector<HTMLInputElement>('[data-toolbar-font-size]')!

        act(() => {
            fireEvent.change(input, { target: { value: '20' } })
        })
        expect(onStyleWrite).toHaveBeenLastCalledWith({ key: ['fontSize'], value: 20, final: false })

        // live 写落文档 → 父级投影新 props（受控值随文档走）→ blur 收口读到已提交值
        rerender({ fontSize: 20 })
        act(() => {
            fireEvent.blur(input)
        })
        expect(onStyleWrite).toHaveBeenLastCalledWith({ key: ['fontSize'], value: 20, final: true })

        act(() => {
            fireEvent.change(input, { target: { value: 'abc' } })
        })
        const callsAfterInvalid = onStyleWrite.mock.calls.length

        act(() => {
            fireEvent.change(input, { target: { value: 'abc' } })
            fireEvent.blur(input)
        })
        expect(onStyleWrite.mock.calls.length).toBe(callsAfterInvalid) // 非法值不提交

        act(() => {
            fireEvent.change(input, { target: { value: '0' } })
        })
        expect(onStyleWrite).toHaveBeenLastCalledWith({ key: ['fontSize'], value: 1, final: false }) // 下限钳 1
    })
})

describe('字体下拉与字色拾色', () => {
    it('注入清单缝：内置默认 + 清单项 + 清单外当前引用原样保留；change 写 font final', () => {
        const picker: FontPickerContext = {
            entries: [
                { label: 'Open Sans（演示字体）', ref: '/fonts/open-sans.ttf' },
                { label: '系统黑体', ref: '' },
            ],
            canUpload: false,
            uploadFont: async () => '',
        }
        const { root, onStyleWrite } = mountToolbar({ font: '/fonts/other.ttf' }, picker)
        const select = root.querySelector<HTMLSelectElement>('[data-toolbar-font]')!
        const values = Array.from(select.options).map((option) => option.value)
        expect(values).toEqual(['', '/fonts/open-sans.ttf', '/fonts/other.ttf']) // ref '' 条目不入列

        act(() => {
            select.value = '/fonts/open-sans.ttf'
            fireEvent.change(select)
        })
        expect(onStyleWrite).toHaveBeenCalledWith({ key: ['font'], value: '/fonts/open-sans.ttf', final: true })
    })

    it('未注入清单缝：退化内置默认 + 当前引用两态', () => {
        const { root } = mountToolbar({ font: '/fonts/only.ttf' }, null)
        const select = root.querySelector<HTMLSelectElement>('[data-toolbar-font]')!
        expect(Array.from(select.options).map((option) => option.value)).toEqual(['', '/fonts/only.ttf'])
    })

    it('字色拾色：input live 合并、blur 收口（值去重下 change 不可靠，真实用户 blur 路径同门）', () => {
        const { root, onStyleWrite, rerender } = mountToolbar({ fontColor: '#111827' })
        const color = root.querySelector<HTMLInputElement>('[data-toolbar-font-color]')!

        // React 受控输入有值去重 + tracker 劫持：设值须经 RTL target-init；React
        // onChange = live 缝（拖动实时合并），收口走 blur（真实用户 blur 路径，
        // 与 change 双发幂等同门）
        act(() => {
            fireEvent.change(color, { target: { value: '#aa2233' } })
        })
        expect(onStyleWrite).toHaveBeenLastCalledWith({ key: ['fontColor'], value: '#aa2233', final: false })

        // live 写落文档 → 父级投影新 props（受控值随文档走）→ blur 收口读到已提交值
        rerender({ fontColor: '#aa2233' })
        act(() => {
            fireEvent.blur(color)
        })
        expect(onStyleWrite).toHaveBeenLastCalledWith({ key: ['fontColor'], value: '#aa2233', final: true })
    })
})
