// @vitest-environment jsdom
/**
 * 面板呈现件镜像（PanelIcon / Tooltip）：
 * - PanelIcon：lucide 图标统一档（size 14 缺省，可 prop 覆盖），消费方按名引
 *   图标经 prop 注入（摇树按引用走）；className 等额外 props 透传图标组件。
 * - Tooltip：悬停/键盘聚焦延迟气泡（缺省 300ms 档，聚焦即时）——离开/失焦/
 *   按下即隐；气泡 portal 到 body、role=tooltip + 稳定 id，显示时给被包裹控件
 *   写 aria-describedby、隐藏摘除（无障碍接线）。jsdom 量不到尺寸（0）——
 *   placePopupInViewport 降级路径「放得下/原锚放」，气泡照常开合可断言。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AlignStartVertical } from 'lucide-react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PanelIcon } from '../../src/shared/PanelIcon'
import { Tooltip } from '../../src/shared/Tooltip'

beforeEach(() => {
    vi.useFakeTimers()
})
afterEach(() => {
    vi.useRealTimers()
    cleanup()
})

describe('PanelIcon：lucide 图标统一档', () => {
    it('缺省档渲染 14px svg（面板 11.5px 字号尺度的统一档）', () => {
        const { container } = render(<PanelIcon icon={AlignStartVertical} />)
        const svg = container.querySelector('svg')
        expect(svg).not.toBeNull()
        expect(svg?.getAttribute('width')).toBe('14')
        expect(svg?.getAttribute('height')).toBe('14')
    })

    it('size 可覆盖；className 透传（AlignField 宫格 flex 布局消费）', () => {
        const { container } = render(<PanelIcon icon={AlignStartVertical} size={12} className="text-cn-muted" />)
        const svg = container.querySelector('svg')
        expect(svg?.getAttribute('width')).toBe('12')
        expect(svg?.getAttribute('class')).toContain('text-cn-muted')
    })
})


/** 必有化：fireEvent 目标不可空（query 缺失即测试前提破缺，显式报错） */
const required = (el: HTMLElement | null, what: string): HTMLElement => {
    if (el === null) throw new Error(`${what} 未渲染`)
    return el
}

describe('Tooltip：悬停/聚焦延迟气泡', () => {
    it('悬停满延迟档出泡（portal 到 body、role=tooltip），离开即隐', () => {
        const { unmount } = render(
            <Tooltip label="左对齐">
                <button type="button">对齐钮</button>
            </Tooltip>,
        )
        const wrapper = required(screen.getByText('对齐钮').parentElement, 'Tooltip 包裹层')
        expect(wrapper?.getAttribute('class')).toContain('cn-tooltip')
        expect(document.querySelector('[data-tooltip]')).toBeNull()

        act(() => {
            fireEvent.mouseEnter(wrapper)
            vi.advanceTimersByTime(300)
        })
        const bubble = document.querySelector('[role="tooltip"][data-tooltip]')
        expect(bubble).not.toBeNull()
        expect(bubble?.textContent).toBe('左对齐')

        act(() => {
            fireEvent.mouseLeave(wrapper)
        })
        expect(document.querySelector('[role="tooltip"][data-tooltip]')).toBeNull()
        unmount()
    })

    it('键盘聚焦即时出泡（不等延迟档）；pointerdown 按下即隐', () => {
        const { unmount } = render(
            <Tooltip label="居中对齐">
                <button type="button">对齐钮</button>
            </Tooltip>,
        )
        const wrapper = required(screen.getByText('对齐钮').parentElement, 'Tooltip 包裹层')
        act(() => {
            fireEvent.focusIn(wrapper)
        })
        expect(document.querySelector('[role="tooltip"]')).not.toBeNull()

        act(() => {
            fireEvent.pointerDown(wrapper, { bubbles: true })
        })
        expect(document.querySelector('[role="tooltip"]')).toBeNull()
        unmount()
    })

    it('aria-describedby 接线：显示时写在被包裹控件、隐藏时摘除', () => {
        const { unmount } = render(
            <Tooltip label="顶对齐">
                <button type="button">对齐钮</button>
            </Tooltip>,
        )
        const button = screen.getByText('对齐钮')
        const wrapper = required(button.parentElement, 'Tooltip 包裹层')
        expect(button.getAttribute('aria-describedby')).toBeNull()

        act(() => {
            fireEvent.mouseEnter(wrapper)
            vi.advanceTimersByTime(300)
        })
        const bubble = document.querySelector('[role="tooltip"]')
        expect(button.getAttribute('aria-describedby')).toBe(bubble?.getAttribute('id'))

        act(() => {
            fireEvent.mouseLeave(wrapper)
        })
        expect(button.getAttribute('aria-describedby')).toBeNull()
        unmount()
    })

    it('悬停未满延迟不出泡（300ms 档语义）；卸载清挂起定时器不出泡', () => {
        const { unmount } = render(
            <Tooltip label="底对齐">
                <button type="button">对齐钮</button>
            </Tooltip>,
        )
        const wrapper = required(screen.getByText('对齐钮').parentElement, 'Tooltip 包裹层')
        act(() => {
            fireEvent.mouseEnter(wrapper)
            vi.advanceTimersByTime(100)
        })
        expect(document.querySelector('[role="tooltip"]')).toBeNull()

        act(() => {
            fireEvent.mouseLeave(wrapper)
            vi.advanceTimersByTime(400)
        })
        expect(document.querySelector('[role="tooltip"]')).toBeNull()
        unmount()
    })
})
