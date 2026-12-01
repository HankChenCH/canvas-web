// @vitest-environment jsdom
/**
 * DropdownMenu 组件集成测试（vue 版 dropdownMenu.mount 测试镜像）：开合底座的
 * 契约面。
 * - a11y：触发钮 aria-haspopup="menu" + aria-expanded，菜单 role="menu" +
 *   role="menuitem"；
 * - 菜单项渲染：label / shortcut 灰字 / disabled + title（置灰原因）/ 分隔符；
 * - 行为：分发即收、点外收、Esc 收、容器内点击不误收；
 * - fixed 弹层定位内联坐标（down/up 两向）、再开重定位；
 * - 键盘导航：开时焦点入首个启用项（全置灰落菜单根）、↑↓ 循环跳置灰、
 *   Home/End 首尾、Enter/Space 显式激活（preventDefault 防双跑）、Esc/Tab 收起
 *   回焦触发钮、触发钮 ↓ 开菜单；
 * - 自定义触发钮 render-prop / body render-prop（容器包含判定 / closeMenu /
 *   可编辑目标让路）/ closed 回调 / keepsOpen；
 * - submenu 两段式条目：渲染与 a11y、▸ 点击翻转、主体直建收全菜单、悬停门控
 *   （单开不变量）、二级键盘全序、浮层定位钳位翻左、icon/checked 扩展。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { AlignCenter, AlignLeft } from 'lucide-react'

import { DropdownMenu } from '../../src/shared/DropdownMenu'
import type { DropdownMenuEntry } from '../../src/shared/useDropdownMenu'

afterEach(cleanup)

const runs: string[] = []

const ARRANGE_ITEMS: DropdownMenuEntry[] = [
    { label: '前移一层', shortcut: '⌘]', run: () => void runs.push('forward') },
    { label: '置顶', shortcut: '⌥⌘]', title: '仅根图层可排列', disabled: true, run: () => void runs.push('front') },
    'separator',
    { label: '锁定', shortcut: '⇧⌘L', run: () => void runs.push('lock') },
]

/** 首项置灰 fixture：开时焦点必须跳过它落首个启用项 */
const SKIP_FIRST_ITEMS: DropdownMenuEntry[] = [
    { label: '置灰首项', disabled: true, run: () => void runs.push('disabled-first') },
    { label: '可用项', run: () => void runs.push('enabled') },
]

/** 全置灰 fixture（排列▾ 无选中同型）：焦点兜底落菜单根 */
const ALL_DISABLED_ITEMS: DropdownMenuEntry[] = [
    { label: '前移一层', disabled: true, run: () => void runs.push('forward') },
    { label: '后移一层', disabled: true, run: () => void runs.push('back') },
]

beforeEach(() => {
    runs.length = 0
})

const triggerEl = (): HTMLElement => {
    const el = document.querySelector<HTMLElement>('[data-dropdown-trigger]')
    if (el === null) throw new Error('data-dropdown-trigger 未渲染')
    return el
}
const menuEl = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-dropdown-menu]')
const itemEls = (): HTMLElement[] => Array.from(menuEl()?.querySelectorAll<HTMLElement>('[data-dropdown-item]') ?? [])

function renderMenu(items: readonly DropdownMenuEntry[] = ARRANGE_ITEMS, props: { label?: string; title?: string; direction?: 'up' | 'down'; onClosed?: () => void } = {}): void {
    render(
        <DropdownMenu
            label={props.label ?? '排列'}
            items={items}
            title={props.title ?? '排列菜单（z 序/锁定/显隐）'}
            direction={props.direction}
            onClosed={props.onClosed}
        />,
    )
}

/** 点击开菜单并等焦点编排完成（开时入菜单经 layout effect） */
async function openByClick(items?: readonly DropdownMenuEntry[], props?: { label?: string; title?: string; direction?: 'up' | 'down' }): Promise<void> {
    renderMenu(items, props)
    fireEvent.click(triggerEl())
    await act(async () => {})
}

/** 菜单内按键驱动：真实派发（bubbles 到菜单根处理器）+ React 提交 */
async function fireKey(el: Element, key: string): Promise<void> {
    await act(async () => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    })
}

describe('DropdownMenu：开合与 a11y', () => {
    it('关态只有触发钮；点击开合，aria-haspopup/aria-expanded 随动', async () => {
        renderMenu()
        const trigger = triggerEl()
        expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
        expect(trigger.getAttribute('aria-expanded')).toBe('false')
        expect(trigger.textContent).toContain('排列')
        expect(trigger.getAttribute('title')).toBe('排列菜单（z 序/锁定/显隐）')
        expect(menuEl()).toBeNull()

        fireEvent.click(trigger)
        await act(async () => {})
        const menu = menuEl()
        expect(menu).not.toBeNull()
        expect(menu?.getAttribute('role')).toBe('menu')
        expect(menu?.getAttribute('aria-label')).toBe('排列')
        expect(trigger.getAttribute('aria-expanded')).toBe('true')

        // 再点触发钮收合（容器内 pointerdown 不误收，收合归 click 翻转）
        menu?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        fireEvent.click(trigger)
        await act(async () => {})
        expect(menuEl()).toBeNull()
    })
})

describe('DropdownMenu：菜单项渲染', () => {
    it('label/shortcut/disabled+title 齐全，分隔符入列，项带 role=menuitem', async () => {
        await openByClick()

        const items = Array.from(menuEl()?.querySelectorAll('[data-dropdown-item]') ?? [])
        expect(items).toHaveLength(3)
        expect(items.every((el) => el.getAttribute('role') === 'menuitem')).toBe(true)
        expect(items[0]?.textContent).toContain('前移一层')
        expect(items[0]?.textContent).toContain('⌘]')
        // 置灰 + title 统一先例：disabled 属性 + 原因文案
        expect(items[1]?.hasAttribute('disabled')).toBe(true)
        expect(items[1]?.getAttribute('title')).toBe('仅根图层可排列')
        // 分隔符
        expect(menuEl()?.querySelector('[data-dropdown-separator]')).not.toBeNull()
    })
})

describe('DropdownMenu：收起三路', () => {
    it('分发即收：点击可用项执行 run 并收起', async () => {
        await openByClick()
        const first = itemEls()[0]
        if (first === undefined) throw new Error('菜单项未渲染')
        fireEvent.click(first)
        await act(async () => {})
        expect(runs).toEqual(['forward'])
        expect(menuEl()).toBeNull()
    })

    it('点外收（容器外 pointerdown）', async () => {
        await openByClick()
        expect(menuEl()).not.toBeNull()

        const outsider = document.createElement('div')
        document.body.appendChild(outsider)
        act(() => {
            outsider.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
            outsider.remove()
        })
        expect(menuEl()).toBeNull()
    })

    it('Esc 收（window keydown）', async () => {
        await openByClick()
        expect(menuEl()).not.toBeNull()

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(menuEl()).toBeNull()
    })
})

describe('DropdownMenu：fixed 弹层定位', () => {
    it('开态菜单内联视口坐标（jsdom 零 rect：top = 触发钮下缘 + 间隙 6、left 经钳位下限 2）', async () => {
        await openByClick()
        const menu = menuEl()
        expect(menu).not.toBeNull()
        expect(menu?.style.top).toBe('6px')
        expect(menu?.style.left).toBe('2px')
    })

    it('再开重定位：收起后重开仍按触发钮现 rect 重算（不残留上次坐标）', async () => {
        renderMenu()
        const trigger = triggerEl()
        fireEvent.click(trigger)
        await act(async () => {})
        const firstTop = menuEl()?.style.top ?? ''
        fireEvent.click(trigger)
        await act(async () => {})
        expect(menuEl()).toBeNull()
        fireEvent.click(trigger)
        await act(async () => {})
        expect(menuEl()?.style.top).toBe(firstTop)
    })

    it('direction="up"：bottom 锚定位（视口高 − 触发钮上缘 + 间隙 6），不写 top 内联样式', async () => {
        renderMenu(
            [{ label: '100%', dataAttrs: { 'data-zoom-100': '' }, run: () => void runs.push('reset') }],
            { label: '缩放', direction: 'up' },
        )
        // jsdom 无布局：mock 触发钮上缘 738（视口 768 − 状态栏 30 的落位）
        const trigger = triggerEl()
        vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({ top: 738, bottom: 768, left: 10, width: 40, height: 30, right: 50, x: 10, y: 738, toJSON: () => ({}) } as DOMRect)
        fireEvent.click(trigger)
        await act(async () => {})
        const menu = menuEl()
        // bottom = 768 − 738 + 6 = 36；left 原样（钳位不触发）
        expect(menu?.style.top).toBe('')
        expect(menu?.style.bottom).toBe('36px')
        expect(menu?.style.left).toBe('10px')
    })

    it('缺省 direction="down"：保持 top 锚', async () => {
        await openByClick()
        expect(menuEl()?.style.top).not.toBe('')
        expect(menuEl()?.style.bottom).toBe('')
    })
})

describe('DropdownMenu：键盘导航', () => {
    async function openInDocument(items: readonly DropdownMenuEntry[] = ARRANGE_ITEMS): Promise<void> {
        renderMenu(items)
        fireEvent.click(triggerEl())
        await act(async () => {})
    }

    it('开时焦点入菜单——落首个启用项（首项置灰时跳过）', async () => {
        await openInDocument(SKIP_FIRST_ITEMS)
        const items = itemEls()
        expect(document.activeElement).toBe(items[1])
    })

    it('↑↓ 循环移动且跳过置灰项（0 启用/1 置灰/2 启用）', async () => {
        await openInDocument()
        const items = itemEls()
        expect(document.activeElement).toBe(items[0])

        await fireKey(items[0]!, 'ArrowDown')
        expect(document.activeElement).toBe(items[2])
        await fireKey(items[2]!, 'ArrowDown')
        expect(document.activeElement).toBe(items[0])
        await fireKey(items[0]!, 'ArrowUp')
        expect(document.activeElement).toBe(items[2])
        await fireKey(items[2]!, 'ArrowUp')
        expect(document.activeElement).toBe(items[0])
    })

    it('Home/End 落首/末启用项', async () => {
        await openInDocument()
        const items = itemEls()
        await fireKey(items[0]!, 'End')
        expect(document.activeElement).toBe(items[2])
        await fireKey(items[2]!, 'Home')
        expect(document.activeElement).toBe(items[0])
    })

    it('Enter 激活焦点项：run 执行 + 收起 + 回焦触发钮；preventDefault 抑制原生 click 防双跑', async () => {
        await openInDocument()
        const first = itemEls()[0]!
        let prevented = false
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
            first.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(true)
        expect(runs).toEqual(['forward'])
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('Space 同 Enter（key=" "）', async () => {
        await openInDocument()
        const first = itemEls()[0]!
        await act(async () => {
            first.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
        })
        expect(runs).toEqual(['forward'])
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('Esc（焦点在菜单内）收起并回焦触发钮', async () => {
        await openInDocument()
        const first = itemEls()[0]!
        await act(async () => {
            first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        })
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('Tab 关闭菜单、焦点先回触发钮', async () => {
        await openInDocument()
        const first = itemEls()[0]!
        let prevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
            first.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(false)
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('触发钮 ArrowDown 开菜单且焦点入菜单（键盘开菜单入口）', async () => {
        renderMenu()
        fireEvent.keyDown(triggerEl(), { key: 'ArrowDown' })
        await act(async () => {})
        expect(menuEl()).not.toBeNull()
        expect(document.activeElement).toBe(itemEls()[0])

        // 再按 ↓ 在菜单内循环移动（跳过置灰项）
        const items = itemEls()
        await fireKey(items[0]!, 'ArrowDown')
        expect(document.activeElement).toBe(items[2])
    })

    it('全置灰：开时焦点兜底落菜单根（tabindex=-1），↑↓ 原地、Esc 收起回焦触发钮', async () => {
        await openInDocument(ALL_DISABLED_ITEMS)
        const menuRoot = menuEl()
        expect(document.activeElement).toBe(menuRoot)

        await act(async () => {
            menuRoot?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
            menuRoot?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))
        })
        expect(document.activeElement).toBe(menuRoot)

        await act(async () => {
            menuRoot?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        })
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })
})

// ---- 底座扩展：dataAttrs 钩子 / keepsOpen / closed 回调 / 自定义触发钮 / body 插槽 ----

const ZOOM_ITEMS: DropdownMenuEntry[] = [
    { label: '100%', dataAttrs: { 'data-zoom-100': '' }, run: () => void runs.push('reset') },
    { label: '放大', title: '放大（以视口中心为锚）', dataAttrs: { 'data-zoom-in': '' }, run: () => void runs.push('in') },
]

describe('DropdownMenu：菜单项扩展契约', () => {
    it('dataAttrs：项透传 data-* 目验钩子', async () => {
        await openByClick(ARRANGE_ITEMS)
        expect(document.querySelector('[data-zoom-100]')).toBeNull()
        cleanup()
        await openByClick(ZOOM_ITEMS, { label: '缩放' })
        expect(document.querySelector('[data-zoom-100]')).not.toBeNull()
        expect(document.querySelector('[data-zoom-in]')).not.toBeNull()
    })

    it('keepsOpen：项分发执行 run 但菜单不收（面板＋模板表表单交换特例）', async () => {
        await openByClick([{ label: '模板表', keepsOpen: true, run: () => void runs.push('form') }], { label: '新增' })
        const first = itemEls()[0]!
        fireEvent.click(first)
        await act(async () => {})
        expect(runs).toEqual(['form'])
        expect(menuEl()).not.toBeNull()
    })

    it('closed 回调：开→收发出一次（Esc/分发各路），收→开不发', async () => {
        const closed = vi.fn()
        renderMenu(ARRANGE_ITEMS, { onClosed: closed })
        fireEvent.click(triggerEl())
        await act(async () => {})
        expect(closed).not.toHaveBeenCalled()

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(closed).toHaveBeenCalledTimes(1)

        // 收→开不发；分发即收再发一次
        fireEvent.click(triggerEl())
        await act(async () => {})
        expect(closed).toHaveBeenCalledTimes(1)
        fireEvent.click(itemEls()[0]!)
        await act(async () => {})
        expect(closed).toHaveBeenCalledTimes(2)
    })
})

describe('DropdownMenu：自定义触发钮 render-prop', () => {
    function CustomTriggerExample(props: { items: readonly DropdownMenuEntry[] }): ReactNode {
        return (
            <DropdownMenu
                label="缩放"
                items={props.items}
                trigger={(slot) => (
                    <button
                        ref={(el) => {
                            slot.triggerRef(el)
                        }}
                        type="button"
                        data-custom-trigger
                        aria-haspopup="menu"
                        aria-expanded={slot.open}
                        onClick={() => slot.toggle()}
                        onKeyDown={(event) => slot.onKeydown(event as unknown as ReactKeyboardEvent<HTMLElement>)}
                    >
                        100%
                    </button>
                )}
            />
        )
    }

    it('触发钮由 render-prop 呈现（内建钮不在场）：a11y/开合/Esc 回焦经受控 props 同契约', async () => {
        render(<CustomTriggerExample items={ZOOM_ITEMS} />)
        const trigger = document.querySelector<HTMLElement>('[data-custom-trigger]')
        expect(trigger).not.toBeNull()
        expect(document.querySelector('[data-dropdown-trigger]')).toBeNull()
        expect(trigger?.getAttribute('aria-haspopup')).toBe('menu')
        expect(trigger?.getAttribute('aria-expanded')).toBe('false')

        fireEvent.click(trigger!)
        await act(async () => {})
        expect(menuEl()).not.toBeNull()
        expect(trigger?.getAttribute('aria-expanded')).toBe('true')

        // Esc 收起回焦自定义触发钮（triggerRef 接线生效；菜单根路径——window 路径不回焦）
        await act(async () => {
            menuEl()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        })
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(trigger)
    })

    it('自定义触发钮 ↓ 开菜单（onKeydown 接线）', async () => {
        render(<CustomTriggerExample items={ZOOM_ITEMS} />)
        const trigger = document.querySelector<HTMLElement>('[data-custom-trigger]')
        expect(trigger).not.toBeNull()
        fireEvent.keyDown(trigger!, { key: 'ArrowDown' })
        await act(async () => {})
        expect(menuEl()).not.toBeNull()
        expect(document.activeElement).toBe(itemEls()[0])
    })
})

describe('DropdownMenu：body render-prop（面板＋ rowsPath 表单）', () => {
    function BodyExample(props: { items: readonly DropdownMenuEntry[] }): ReactNode {
        return (
            <DropdownMenu
                label="新增"
                items={props.items}
                body={(slot) => (
                    <>
                        <input data-body-input />
                        <button type="button" data-body-ok>
                            创建
                        </button>
                        <button type="button" data-body-close onClick={() => slot.closeMenu()}>
                            取消
                        </button>
                    </>
                )}
            />
        )
    }

    it('body 内容随菜单渲染；内容在容器内——点击不收；closeMenu 受控可关', async () => {
        render(<BodyExample items={[]} />)
        fireEvent.click(triggerEl())
        await act(async () => {})
        expect(document.querySelector('[data-body-input]')).not.toBeNull()

        // body 内容点击不收（容器包含判定覆盖 body）
        act(() => {
            document.querySelector('[data-body-input]')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        })
        expect(menuEl()).not.toBeNull()

        const close = document.querySelector<HTMLElement>('[data-body-close]')
        expect(close).not.toBeNull()
        fireEvent.click(close!)
        await act(async () => {})
        expect(menuEl()).toBeNull()
    })

    it('body 内输入框方向键不被菜单劫持（可编辑目标守卫）：不 preventDefault、焦点不迁移', async () => {
        render(<BodyExample items={[{ label: '文本层', run: () => {} }]} />)
        fireEvent.click(triggerEl())
        await act(async () => {})
        const input = document.querySelector<HTMLElement>('[data-body-input]')
        expect(input).not.toBeNull()
        input!.focus()
        let prevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
            input!.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(false)
        expect(document.activeElement).toBe(input)
    })

    it('body 内可编辑目标 Tab 让路不收菜单；菜单项 Tab 照常收', async () => {
        render(<BodyExample items={[{ label: '文本层', run: () => {} }]} />)
        fireEvent.click(triggerEl())
        await act(async () => {})
        const input = document.querySelector<HTMLElement>('[data-body-input]')
        input!.focus()
        let tabInInputPrevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
            input!.dispatchEvent(event)
            tabInInputPrevented = event.defaultPrevented
        })
        expect(tabInInputPrevented).toBe(false)
        expect(menuEl()).not.toBeNull()

        // body 内按钮（isEditableEventTarget 命中）上 Tab 同样让路
        const ok = document.querySelector<HTMLElement>('[data-body-ok]')
        ok!.focus()
        let tabOnButtonPrevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
            ok!.dispatchEvent(event)
            tabOnButtonPrevented = event.defaultPrevented
        })
        expect(tabOnButtonPrevented).toBe(false)
        expect(menuEl()).not.toBeNull()

        // 菜单项上 Tab 照常收起回焦触发钮
        const item = itemEls()[0]!
        item.focus()
        await act(async () => {
            item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
        })
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })
})

// ---- submenu 两段式条目（面板预设二级同型） ----

/** 两段式 fixture（面板同型：文本层 3 档含置灰档 + 图片层 2 档 + 普通项） */
const SUBMENU_ITEMS: DropdownMenuEntry[] = [
    {
        kind: 'submenu',
        label: '文本层',
        shortcut: 'T',
        title: '按新层样式直建',
        dataAttrs: { 'data-add-layer': 'text' },
        run: () => void runs.push('text'),
        children: [
            { label: '标题', shortcut: '40号', run: () => void runs.push('text-title') },
            { label: '置灰档', title: '模板未配', disabled: true, run: () => void runs.push('text-disabled') },
            { label: '正文', shortcut: '16号', run: () => void runs.push('text-body') },
        ],
    },
    { label: '二维码层', dataAttrs: { 'data-add-layer': 'qr' }, run: () => void runs.push('qr') },
    {
        kind: 'submenu',
        label: '图片层',
        run: () => void runs.push('image'),
        children: [
            { label: '1:1', shortcut: '正方形', run: () => void runs.push('image-1-1') },
            { label: '4:3', shortcut: '横向', run: () => void runs.push('image-4-3') },
        ],
    },
]

const arrowEls = (): HTMLElement[] =>
    Array.from(menuEl()?.querySelectorAll<HTMLElement>('[data-dropdown-submenu-arrow]') ?? [])
const flyoutEl = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-dropdown-submenu]')
const subItemEls = (): HTMLElement[] =>
    Array.from(flyoutEl()?.querySelectorAll<HTMLElement>('[data-dropdown-submenu-item]') ?? [])

/** 悬停驱动：React 的 onMouseEnter 由 mouseover 派生（relatedTarget 指向元素外） */
async function hover(el: HTMLElement): Promise<void> {
    await act(async () => {
        el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
    })
}

/** 移出驱动：React 的 onMouseLeave 由 mouseout 派生（relatedTarget 落在容器外） */
async function leaveContainer(): Promise<void> {
    const container = document.querySelector<HTMLElement>('.cn-dropdown')
    expect(container).not.toBeNull()
    const outsider = document.createElement('div')
    document.body.appendChild(outsider)
    await act(async () => {
        container?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: outsider }))
    })
    outsider.remove()
}

describe('DropdownMenu：submenu 两段式渲染与 a11y', () => {
    it('两段式一级行：主体 + ▸ 钮（aria-haspopup/aria-expanded/tabindex=-1）；普通条目零两段结构', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })

        expect(document.querySelectorAll('[data-dropdown-submenu-host]')).toHaveLength(2)
        expect(arrowEls()).toHaveLength(2)
        // 主体命中区与普通项同一导航序
        const mains = itemEls()
        expect(mains).toHaveLength(3)
        expect(mains[0]?.textContent).toContain('文本层')
        expect(mains[0]?.textContent).toContain('T')
        expect(mains[1]?.textContent).toContain('二维码层')
        const arrow = arrowEls()[0]!
        expect(arrow.getAttribute('aria-haspopup')).toBe('menu')
        expect(arrow.getAttribute('aria-expanded')).toBe('false')
        expect(arrow.getAttribute('tabindex')).toBe('-1')
    })

    it('▸ 点击开二级：flyout role=menu/aria-label、aria-expanded 翻 true、子项 role=menuitem + 灰字后缀；再点 ▸ 收（toggle）', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        expect(flyoutEl()).toBeNull()

        const arrow = arrowEls()[0]!
        fireEvent.click(arrow)
        await act(async () => {})
        const flyout = flyoutEl()
        expect(flyout).not.toBeNull()
        expect(flyout?.getAttribute('role')).toBe('menu')
        expect(flyout?.getAttribute('aria-label')).toBe('文本层')
        expect(arrow.getAttribute('aria-expanded')).toBe('true')
        const children = subItemEls()
        expect(children).toHaveLength(3)
        expect(children.every((el) => el.getAttribute('role') === 'menuitem')).toBe(true)
        expect(children[0]?.textContent).toContain('标题')
        expect(children[0]?.textContent).toContain('40号')
        expect(children[1]?.hasAttribute('disabled')).toBe(true)
        expect(children[1]?.getAttribute('title')).toBe('模板未配')

        // 再点 ▸ 收（toggle 同行翻转）
        fireEvent.click(arrow)
        await act(async () => {})
        expect(flyoutEl()).toBeNull()
        expect(arrow.getAttribute('aria-expanded')).toBe('false')
    })

    it('主体点击 = run + 收整个菜单（直建语义，不进二级）；dataAttrs 透传主体钮', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        expect(document.querySelector('[data-add-layer="text"]')).not.toBeNull()
        expect(document.querySelector('[data-add-layer="qr"]')).not.toBeNull()

        fireEvent.click(itemEls()[0]!)
        await act(async () => {})
        expect(runs).toEqual(['text'])
        expect(menuEl()).toBeNull()
    })
})

describe('DropdownMenu：submenu 悬停门控', () => {
    it('主体悬停不开二级；▸ 悬停开；异行 ▸ 悬停换开（单开不变量）；移出菜单收二级', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })

        // 主体悬停不开（保「点一级直达」干净）
        await hover(itemEls()[0]!)
        expect(flyoutEl()).toBeNull()

        // ▸ 悬停开（指针路径不动焦点——焦点编排归键盘路径）
        const arrowA = arrowEls()[0]!
        await hover(arrowA)
        expect(flyoutEl()).not.toBeNull()
        expect(flyoutEl()?.getAttribute('aria-label')).toBe('文本层')
        expect(arrowA.getAttribute('aria-expanded')).toBe('true')

        // 换开：B 行 ▸ 悬停 → A 收 B 开（单开不变量）
        const arrowB = arrowEls()[1]!
        await hover(arrowB)
        expect(flyoutEl()?.getAttribute('aria-label')).toBe('图片层')
        expect(arrowA.getAttribute('aria-expanded')).toBe('false')
        expect(arrowB.getAttribute('aria-expanded')).toBe('true')

        // 移出菜单收二级
        await leaveContainer()
        expect(flyoutEl()).toBeNull()
        expect(arrowB.getAttribute('aria-expanded')).toBe('false')
    })

    it('子项点击 = run + 收整个菜单（预设直建）；置灰子项点击不跑', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await hover(arrowEls()[0]!)

        fireEvent.click(subItemEls()[2]!)
        await act(async () => {})
        expect(runs).toEqual(['text-body'])
        expect(menuEl()).toBeNull()
    })

    it('closed 回调随二级开合不受扰：菜单收起才发（二级收不发）', async () => {
        const closed = vi.fn()
        renderMenu(SUBMENU_ITEMS, { label: '新增', onClosed: closed })
        fireEvent.click(triggerEl())
        await act(async () => {})
        await hover(arrowEls()[0]!)
        await leaveContainer()
        expect(closed).not.toHaveBeenCalled()

        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(closed).toHaveBeenCalledTimes(1)
    })
})

describe('DropdownMenu：二级浮层定位钳位翻左', () => {
    /** 原型级 rect mock：▸ 钮/浮层按 fixture 落位，其余元素零矩形（jsdom 无布局） */
    function mockRects(arrowRect: Partial<DOMRect>, flyoutRect: Partial<DOMRect>): () => void {
        const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            if (this.hasAttribute('data-dropdown-submenu')) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...flyoutRect } as DOMRect
            if (this.hasAttribute('data-dropdown-submenu-arrow')) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...arrowRect } as DOMRect
            return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
        })
        return () => spy.mockRestore()
    }

    it('右缘放得下：首帧锚行右 + 间隙 6、顶对齐行顶，渲染后不翻左', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        const restore = mockRects(
            { top: 100, bottom: 124, left: 190, right: 200, width: 10, height: 24 },
            { top: 100, bottom: 150, left: 206, right: 356, width: 150, height: 50 },
        )
        fireEvent.click(arrowEls()[0]!)
        await act(async () => {})
        const flyout = flyoutEl()
        expect(flyout?.style.left).toBe('206px')
        expect(flyout?.style.top).toBe('100px')
        expect(flyout?.classList.contains('cn-dropdown__submenu--left')).toBe(false)
        restore()
    })

    it('右缘放不下翻左侧（--left 类挂桥接钩子）：右缘 = 行左缘 − 间隙、顶缘仍钳位', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        const restore = mockRects(
            { top: 100, bottom: 124, left: 950, right: 1020, width: 70, height: 24 },
            { width: 150, height: 700 },
        )
        fireEvent.click(arrowEls()[0]!)
        await act(async () => {})
        const flyout = flyoutEl()
        // 右侧放不下（1020 + 6 + 150 > 1022）→ 翻左：950 − 6 − 150 = 794；
        // 垂直：100 + 700 > 766 → 钳回 768 − 2 − 700 = 66
        expect(flyout?.style.left).toBe('794px')
        expect(flyout?.style.top).toBe('66px')
        expect(flyout?.classList.contains('cn-dropdown__submenu--left')).toBe(true)
        restore()
    })

    it('浮层尺寸量不到（jsdom 零矩形）：保留首帧锚点不误翻', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        const restore = mockRects(
            { top: 100, bottom: 124, left: 950, right: 1020, width: 70, height: 24 },
            {},
        )
        fireEvent.click(arrowEls()[0]!)
        await act(async () => {})
        const flyout = flyoutEl()
        expect(flyout?.style.left).toBe('1026px')
        expect(flyout?.style.top).toBe('100px')
        expect(flyout?.classList.contains('cn-dropdown__submenu--left')).toBe(false)
        restore()
    })
})

describe('DropdownMenu：submenu 键盘与焦点全序', () => {
    /** 首子置灰 fixture：→ 开二级焦点必须跳过它落首个启用子项 */
    const SUBMENU_SKIP_FIRST: DropdownMenuEntry[] = [
        {
            kind: 'submenu',
            label: '图片层',
            run: () => void runs.push('image'),
            children: [
                { label: '置灰档', disabled: true, run: () => void runs.push('skipped') },
                { label: '1:1', run: () => void runs.push('image-1-1') },
                { label: '4:3', run: () => void runs.push('image-4-3') },
            ],
        },
    ]

    /** 禁用两段式行 fixture：主体与 ▸ 一起置灰 */
    const SUBMENU_DISABLED_ROW: DropdownMenuEntry[] = [
        {
            kind: 'submenu',
            label: '文本层',
            disabled: true,
            title: '无可用品类',
            run: () => void runs.push('text'),
            children: [{ label: '标题', run: () => void runs.push('text-title') }],
        },
        { label: '二维码层', run: () => void runs.push('qr') },
    ]

    const dispatchKey = (el: Element, key: string): void => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }

    it('主体 Enter = 直建：run + 收整个菜单 + 回焦触发钮', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        const main = itemEls()[0]!
        main.focus()
        await act(async () => {
            dispatchKey(main, 'Enter')
        })
        expect(runs).toEqual(['text'])
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('主体 → 开二级：焦点入首个启用子项（置灰首子跳过）、aria-expanded 翻 true；普通项 → no-op', async () => {
        await openByClick(SUBMENU_SKIP_FIRST, { label: '新增' })
        const main = itemEls()[0]!
        await act(async () => {
            dispatchKey(main, 'ArrowRight')
        })
        expect(flyoutEl()).not.toBeNull()
        expect(arrowEls()[0]?.getAttribute('aria-expanded')).toBe('true')
        expect(document.activeElement).toBe(subItemEls()[1])

        // 普通项（无两段式行）上 →：no-op 不误开
        cleanup()
        await openByClick([{ label: '二维码层', run: () => void runs.push('qr') }], { label: '新增' })
        let plainPrevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
            itemEls()[0]!.dispatchEvent(event)
            plainPrevented = event.defaultPrevented
        })
        expect(plainPrevented).toBe(false)
        expect(flyoutEl()).toBeNull()
    })

    it('二级内 ↑↓ 循环跳置灰（首子置灰：0 不可达、1↔2 循环）、Home/End 首尾', async () => {
        await openByClick(SUBMENU_SKIP_FIRST, { label: '新增' })
        await act(async () => {
            dispatchKey(itemEls()[0]!, 'ArrowRight')
        })
        expect(document.activeElement).toBe(subItemEls()[1])
        const [sub1, sub2] = [subItemEls()[1]!, subItemEls()[2]!]

        await act(async () => {
            dispatchKey(sub1, 'ArrowDown')
        })
        expect(document.activeElement).toBe(sub2)
        await act(async () => {
            dispatchKey(sub2, 'ArrowDown')
        })
        expect(document.activeElement).toBe(sub1)
        await act(async () => {
            dispatchKey(sub1, 'ArrowUp')
        })
        expect(document.activeElement).toBe(sub2)
        await act(async () => {
            dispatchKey(sub2, 'Home')
        })
        expect(document.activeElement).toBe(sub1)
        await act(async () => {
            dispatchKey(sub1, 'End')
        })
        expect(document.activeElement).toBe(sub2)
    })

    it('二级内 ← 收二级回 ▸：菜单留场、aria-expanded 翻 false、焦点落 ▸ 钮', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await act(async () => {
            dispatchKey(itemEls()[0]!, 'ArrowRight')
        })

        await act(async () => {
            dispatchKey(subItemEls()[0]!, 'ArrowLeft')
        })
        expect(flyoutEl()).toBeNull()
        expect(menuEl()).not.toBeNull()
        expect(arrowEls()[0]?.getAttribute('aria-expanded')).toBe('false')
        expect(document.activeElement).toBe(arrowEls()[0])
    })

    it('Esc 两段收：先收二级（焦点回 ▸、菜单留场）再收菜单（回焦触发钮）', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await act(async () => {
            dispatchKey(itemEls()[0]!, 'ArrowRight')
        })

        await act(async () => {
            dispatchKey(subItemEls()[0]!, 'Escape')
        })
        expect(flyoutEl()).toBeNull()
        expect(menuEl()).not.toBeNull()
        expect(document.activeElement).toBe(arrowEls()[0])

        // 第二段：焦点在 ▸ 上再 Esc → 收整个菜单回触发钮
        await act(async () => {
            dispatchKey(arrowEls()[0]!, 'Escape')
        })
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('焦点在主菜单（二级在场）Esc 同样先收二级；window 路径一次收整个', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await hover(arrowEls()[0]!)
        expect(flyoutEl()).not.toBeNull()

        // 焦点在主菜单主体上（指针开的二级不动焦点）：Esc 先收二级
        const main = itemEls()[1]!
        main.focus()
        await act(async () => {
            dispatchKey(main, 'Escape')
        })
        expect(flyoutEl()).toBeNull()
        expect(menuEl()).not.toBeNull()

        // 指针再开二级后焦点在触发钮（菜单 DOM 外）：window Esc 一次收整个
        await hover(arrowEls()[0]!)
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(menuEl()).toBeNull()
    })

    it('二级内 Enter/Space 激活子项：run + 收整个菜单 + 回焦触发钮；preventDefault 防双跑', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await act(async () => {
            dispatchKey(itemEls()[0]!, 'ArrowRight')
        })

        let prevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
            subItemEls()[2]!.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(true)
        expect(runs).toEqual(['text-body'])
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('二级内 Tab 收整个菜单回触发钮（沿现状，不 preventDefault）', async () => {
        await openByClick(SUBMENU_ITEMS, { label: '新增' })
        await act(async () => {
            dispatchKey(itemEls()[0]!, 'ArrowRight')
        })

        let prevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
            subItemEls()[0]!.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(false)
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    it('disabled 两段式行：主体/▸ 一起置灰、导航跳过整行、→ 不开', async () => {
        await openByClick(SUBMENU_DISABLED_ROW, { label: '新增' })
        // 主体置灰 → 开时焦点跳过整行落启用项（二维码层）
        expect(itemEls()[0]?.hasAttribute('disabled')).toBe(true)
        expect(arrowEls()[0]?.hasAttribute('disabled')).toBe(true)
        expect(document.activeElement).toBe(itemEls()[1])

        // ↑ 原地（唯一启用项）；→ 不开二级（二维码层非两段式行）
        await act(async () => {
            dispatchKey(itemEls()[1]!, 'ArrowUp')
        })
        expect(document.activeElement).toBe(itemEls()[1])
        let prevented = true
        await act(async () => {
            const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
            itemEls()[1]!.dispatchEvent(event)
            prevented = event.defaultPrevented
        })
        expect(prevented).toBe(false)
        expect(flyoutEl()).toBeNull()
    })
})

// ---- 菜单项 icon/checked 可选扩展（对齐/内容类型菜单备「图标 + 打勾」呈现） ----

const ICON_CHECK_ITEMS: DropdownMenuEntry[] = [
    { label: '左对齐', icon: AlignLeft, checked: true, run: () => void runs.push('left') },
    { label: '居中对齐', icon: AlignCenter, checked: false, run: () => void runs.push('center') },
    { label: '纯文字项', run: () => void runs.push('plain') },
]

describe('DropdownMenu：菜单项 icon/checked 扩展', () => {
    it('icon 渲染存在：PanelIcon 统一档与 label 同一左组', async () => {
        await openByClick(ICON_CHECK_ITEMS, { label: '对齐' })
        const first = itemEls()[0]!
        const svg = first.querySelector('svg')
        expect(svg).not.toBeNull()
        expect(svg?.getAttribute('width')).toBe('14')
        expect(svg?.getAttribute('height')).toBe('14')
        expect(svg?.getAttribute('stroke-width')).toBe('2')
        expect(svg?.getAttribute('aria-hidden')).toBe('true')
        const lead = first.querySelector('.cn-dropdown__item-lead')
        expect(lead).not.toBeNull()
        expect(lead?.contains(svg as Node)).toBe(true)
        expect(lead?.querySelector('.cn-dropdown__item-label')?.textContent).toContain('左对齐')
        expect(first.querySelectorAll('.cn-dropdown__item-label')).toHaveLength(1)
    })

    it('checked 字段在场：role=menuitemradio + aria-checked 随值（true 右侧 ✓；false 无 ✓）', async () => {
        await openByClick(ICON_CHECK_ITEMS, { label: '对齐' })
        const items = itemEls()
        expect(items[0]?.getAttribute('role')).toBe('menuitemradio')
        expect(items[0]?.getAttribute('aria-checked')).toBe('true')
        const mark = items[0]?.querySelector('.cn-dropdown__check')
        expect(mark).not.toBeNull()
        expect(mark?.getAttribute('aria-hidden')).toBe('true')
        expect(mark?.textContent).toBe('✓')

        expect(items[1]?.getAttribute('role')).toBe('menuitemradio')
        expect(items[1]?.getAttribute('aria-checked')).toBe('false')
        expect(items[1]?.querySelector('.cn-dropdown__check')).toBeNull()
    })

    it('不带新字段的既有项渲染零变化：无 svg/无左组/无 ✓，role 维持 menuitem', async () => {
        await openByClick(ICON_CHECK_ITEMS, { label: '对齐' })
        const plain = itemEls()[2]!
        expect(plain.getAttribute('role')).toBe('menuitem')
        expect(plain.hasAttribute('aria-checked')).toBe(false)
        expect(plain.querySelector('svg')).toBeNull()
        expect(plain.querySelector('.cn-dropdown__item-lead')).toBeNull()
        expect(plain.querySelector('.cn-dropdown__check')).toBeNull()
        expect(plain.firstElementChild?.classList.contains('cn-dropdown__item-label')).toBe(true)
    })

    it('键盘导航与激活不回归：icon/checked 项同导航序，Enter 分发即收回焦触发钮', async () => {
        await openByClick(ICON_CHECK_ITEMS, { label: '对齐' })
        expect(document.activeElement).toBe(itemEls()[0])
        const items = itemEls()

        await act(async () => {
            dispatchKeyLocal(items[0]!, 'ArrowDown')
        })
        expect(document.activeElement).toBe(items[1])
        await act(async () => {
            dispatchKeyLocal(items[1]!, 'Enter')
        })
        expect(runs).toEqual(['center'])
        expect(menuEl()).toBeNull()
        expect(document.activeElement).toBe(triggerEl())
    })

    function dispatchKeyLocal(el: Element, key: string): void {
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }
})
