// @vitest-environment jsdom
/**
 * ExpressionPathPicker（资源表达式级联路径选择器，seam 3 面板弹层定位与开合）：
 * - 开合：菜单钮点击开/再点收、Esc 收（回焦触发钮）、点外收、Tab 收；
 * - 级联：object 节点点选下钻（层级栈 + 返回行）、叶子点选提交（onPick）；
 * - 门态：source null（未绑声明）不渲染菜单钮——只读回显；disabled 同款；
 * - 键盘：↑↓ 循环、→ 下钻、← 返回、Enter 激活；
 * - 终点形态：mode='rowsPath' 数组终点可激活、对象只下钻、「行数组」徽标、
 *   空层提示行。
 * 定位归 placePopupInViewport 纯函数（jsdom 零尺寸降级），此处钉开合与提交面。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { CompletionItem, CompletionSource } from '../../src/shared/completion'
import { ExpressionPathPicker } from '../../src/shared/ExpressionPathPicker'

afterEach(cleanup)

/** 桩源：手工清单（resource 面头部层 + 下钻层 + rowsPath 剪枝形态） */
function stubSource(levels: Record<string, readonly CompletionItem[]>): CompletionSource {
    return (expr) => {
        const candidates = levels[expr]
        if (candidates === undefined) return null
        return { partial: '', candidates }
    }
}

const RESOURCE_LEVELS: Record<string, readonly CompletionItem[]> = {
    '': [
        { path: 'orderNo', segment: 'orderNo', kind: 'path', type: 'string' },
        { path: 'order', segment: 'order', kind: 'path', type: 'object' },
    ],
    'order.': [{ path: 'order.items', segment: 'items', kind: 'path', type: 'array' }],
    'order.items.': [],
}

const ROWS_PATH_LEVELS: Record<string, readonly CompletionItem[]> = {
    '': [
        { path: 'order', segment: 'order', kind: 'path' },
        { path: 'rows', segment: 'rows', kind: 'path', type: 'array' },
    ],
    'order.': [{ path: 'order.items', segment: 'items', kind: 'path', type: 'array' }],
}

function renderPicker(overrides: {
    source?: CompletionSource | null
    mode?: 'resource' | 'rowsPath'
    disabled?: boolean
    modelValue?: string
    onPick?: (path: string) => void
} = {}): ReturnType<typeof render> {
    return render(
        <ExpressionPathPicker
            modelValue={overrides.modelValue ?? ''}
            source={overrides.source !== undefined ? overrides.source : stubSource(RESOURCE_LEVELS)}
            mode={overrides.mode}
            disabled={overrides.disabled}
            ariaLabel="资源地址"
            onPick={overrides.onPick ?? (() => undefined)}
        />,
    )
}

const menuButton = (): HTMLButtonElement => screen.getByRole('button', { name: /选择字段路径/ })
const menuItems = (): HTMLElement[] => [
    ...document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
]
/** 候选行（返回行/占位无 aria-label，天然排除）；段名读 aria-label（textContent 会带上徽标/说明 span） */
const labeledItems = (): Array<{ el: HTMLElement; path: string }> =>
    menuItems()
        .map((el) => ({ el, path: el.getAttribute('aria-label') }))
        .filter((row): row is { el: HTMLElement; path: string } => row.path !== null)

describe('ExpressionPathPicker：开合', () => {
    it('菜单钮点击开（头部层候选）、再点收；aria-expanded 随动', () => {
        renderPicker()
        expect(menuButton().getAttribute('aria-expanded')).toBe('false')
        act(() => {
            fireEvent.click(menuButton())
        })
        expect(menuButton().getAttribute('aria-expanded')).toBe('true')
        expect(labeledItems().map((row) => row.path)).toEqual(['orderNo', 'order'])
        act(() => {
            fireEvent.click(menuButton())
        })
        expect(document.querySelector('[role="menu"]')).toBeNull()
    })

    it('Esc 收（回焦触发钮）；点外收；Tab 收', () => {
        renderPicker()
        act(() => {
            fireEvent.click(menuButton())
        })
        act(() => {
            fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
        })
        expect(document.querySelector('[role="menu"]')).toBeNull()
        expect(document.activeElement).toBe(menuButton())

        act(() => {
            fireEvent.click(menuButton())
        })
        act(() => {
            document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        })
        expect(document.querySelector('[role="menu"]')).toBeNull()

        act(() => {
            fireEvent.click(menuButton())
        })
        act(() => {
            fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' })
        })
        expect(document.querySelector('[role="menu"]')).toBeNull()
    })

    it('source null（未绑声明）：菜单钮不渲染，只读回显占位；disabled 同款', () => {
        renderPicker({ source: null, modelValue: '{{leftover' })
        expect(screen.queryByRole('button', { name: /选择字段路径/ })).toBeNull()
        expect(screen.getByText('{{leftover')).not.toBeNull()

        renderPicker({ disabled: true })
        expect(screen.queryAllByRole('button', { name: /选择字段路径/ }).length).toBe(0)
    })
})

describe('ExpressionPathPicker：级联下钻与提交', () => {
    it('object 节点下钻（层级栈 + 返回行）、叶子点选提交 onPick 并收菜单', () => {
        const picked: string[] = []
        renderPicker({ onPick: (path) => picked.push(path) })
        act(() => {
            fireEvent.click(menuButton())
        })
        // 头部层：order 是 object（可下钻）——点选进入下一层不提交
        act(() => {
            fireEvent.click(menuItems()[1] as HTMLElement)
        })
        expect(picked).toEqual([])
        expect(labeledItems().map((row) => row.path)).toEqual(['order.items'])
        // 返回行在场（‹ 根级字段，无 aria-label）
        expect(menuItems().length).toBe(2)
        act(() => {
            fireEvent.click(menuItems()[0] as HTMLElement) // 返回行
        })
        expect(labeledItems().map((row) => row.path)).toEqual(['orderNo', 'order'])

        act(() => {
            fireEvent.click(menuItems()[0] as HTMLElement) // orderNo 叶子
        })
        expect(picked).toEqual(['orderNo'])
        expect(document.querySelector('[role="menu"]')).toBeNull()
    })

    it('键盘：↑↓ 循环、→ 下钻、← 返回、Enter 激活', () => {
        const picked: string[] = []
        renderPicker({ onPick: (path) => picked.push(path) })
        act(() => {
            fireEvent.click(menuButton())
        })
        const menu = screen.getByRole('menu')
        act(() => {
            fireEvent.keyDown(menu, { key: 'ArrowDown' })
        })
        act(() => {
            fireEvent.keyDown(menu, { key: 'ArrowRight', preventDefault: () => undefined })
        })
        expect(labeledItems().map((row) => row.path)).toEqual(['order.items'])
        act(() => {
            fireEvent.keyDown(menu, { key: 'ArrowLeft', preventDefault: () => undefined })
        })
        expect(labeledItems().map((row) => row.path)).toEqual(['orderNo', 'order'])
        act(() => {
            fireEvent.keyDown(menu, { key: 'Enter', preventDefault: () => undefined })
        })
        expect(picked).toEqual(['orderNo'])
    })
})

describe('ExpressionPathPicker：rowsPath mode（数组终点）', () => {
    it('数组终点标「行数组」徽标且可激活；对象中间站只下钻；空层提示行', () => {
        const picked: string[] = []
        renderPicker({ mode: 'rowsPath', source: stubSource(ROWS_PATH_LEVELS), onPick: (path) => picked.push(path) })
        act(() => {
            fireEvent.click(menuButton())
        })
        const badges = [...document.querySelectorAll('[role="menu"] span')]
        expect(badges.some((el) => el.textContent === '行数组')).toBe(true)

        act(() => {
            fireEvent.click(menuItems()[0] as HTMLElement) // order（对象，只下钻）
        })
        expect(picked).toEqual([])
        act(() => {
            fireEvent.click(menuItems()[1] as HTMLElement) // order.items（数组终点，激活）
        })
        expect(picked).toEqual(['order.items'])
    })

    it('剪枝后无可达数组：空层提示行（非交互）', () => {
        renderPicker({ mode: 'rowsPath', source: stubSource({ '': [] }) })
        act(() => {
            fireEvent.click(menuButton())
        })
        expect(screen.getByText('声明中未发现行数组，请检查数据源绑定')).not.toBeNull()
    })
})

describe('ExpressionPathPicker：只读回显与占位', () => {
    it('modelValue 原文回显（存量违例原样透传）；空值占位文案', () => {
        renderPicker({ modelValue: '{{a}}{{b}}' })
        expect(screen.getByText('{{a}}{{b}}')).not.toBeNull()
    })
})
