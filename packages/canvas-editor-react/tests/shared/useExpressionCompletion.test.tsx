// @vitest-environment jsdom
/**
 * 表达式补全浮层接线（useExpressionCompletion + ExpressionCompletionPopup，
 * seam 3 面板弹层开合面）：trigger/导航/接受/关闭的行为面——
 * - 触发：表达式态输入 `{{` 自动开（配对后浮层经 input 路径自然弹出）；
 *   片段内 `.` 刷新候选；enabled=false（静态态）全部入口短路零补全；
 * - 导航：↑↓ 循环、Enter/Tab 接受、Esc 关；
 * - 接受：替换域换候选段后对宿主派发既有 input + change（与手工输入同路——
 *   面板 commit 管线零改动），随配对值断言；
 * - 关闭：光标离开片段、失焦、点外。
 * 锚点测量 jsdom 降级（getBoundingClientRect 全 0）——placePopupInViewport
 * 「原锚放」路径，坐标断言免（定位语义归 popupPosition 纯函数单测）。
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRef, useState, type ReactNode } from 'react'

import { parseExpressionSchema } from '@hankchen/canvas-editor'

import { ExpressionCompletionPopup } from '../../src/shared/ExpressionCompletionPopup'
import { expressionCompletionSource, expressionFieldContext } from '../../src/shared/expressionContext'
import { useExpressionCompletion } from '../../src/shared/useExpressionCompletion'
import type { CompletionSource } from '../../src/shared/completion'

beforeEach(() => {
    vi.useFakeTimers()
})
afterEach(() => {
    vi.useRealTimers()
    cleanup()
})

/* ---------------------------------------------------------------- 造数 */

const SCHEMA = parseExpressionSchema({
    type: 'object',
    properties: {
        orderNo: { type: 'string', description: '订单编号' },
        rows: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } },
        order: { type: 'object', properties: { city: { type: 'string', description: '城市' } } },
    },
})
if (!SCHEMA.ok) throw new Error(SCHEMA.detail)
const SOURCE: CompletionSource | null = expressionCompletionSource(
    SCHEMA.schema,
    expressionFieldContext(SCHEMA.schema, null, null),
)

/** 接线壳：textarea 直连 targetRef，浮层 state 驱动呈现（PropertyField 同构最小面） */
function Harness(props: { enabled: boolean; source: CompletionSource | null; pairing?: boolean }): ReactNode {
    const targetRef = useRef<HTMLTextAreaElement | null>(null)
    const popupElRef = useRef<HTMLDivElement | null>(null)
    const [staticMode, setStaticMode] = useState(false)
    const enabled = props.enabled && !staticMode
    const wiring = useExpressionCompletion({
        enabled: () => enabled && props.source !== null,
        resolve: (expr) => props.source?.(expr) ?? null,
        popupEl: () => popupElRef.current,
        pairing: () => props.pairing ?? (enabled && props.source !== null),
    })
    return (
        <div>
            <textarea
                aria-label="表达式输入"
                ref={(el) => {
                    targetRef.current = el
                    wiring.targetRef(el)
                }}
                data-testid="host"
            />
            <ExpressionCompletionPopup state={wiring.popup} onSelect={wiring.accept} rootRef={(el) => (popupElRef.current = el as HTMLDivElement | null)} />
            <button type="button" data-testid="mode" onClick={() => setStaticMode(true)}>
                切静态
            </button>
        </div>
    )
}

function renderHost(source: CompletionSource | null = SOURCE, enabled = true, pairing?: boolean) {
    const view = render(<Harness enabled={enabled} source={source} pairing={pairing} />)
    return { view, host: screen.getByTestId('host') as HTMLTextAreaElement }
}

/** 键入（不聚焦派发 input 的 jsdom 快路：直接写值 + input 事件，与非受控控件同路） */
function type(host: HTMLTextAreaElement, value: string, cursor: number): void {
    host.value = value
    host.setSelectionRange(cursor, cursor)
    fireEvent.input(host)
}

describe('useExpressionCompletion：触发与开合', () => {
    it('表达式态输入 `{{` 自动配对并开浮层（候选为头部清单）', () => {
        const { host } = renderHost()
        act(() => {
            type(host, '{{', 2)
        })
        // 配对：值补出 }}、光标回移片段内；浮层经 input 重入路径开
        expect(host.value).toBe('{{}}')
        expect(host.selectionStart).toBe(2)
        const popup = document.querySelector('[role="listbox"]')
        expect(popup).not.toBeNull()
        expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0)
    })

    it('静态态（enabled=false）零补全：`{{` 不配对不开浮层', () => {
        const { host } = renderHost(SOURCE, false)
        act(() => {
            type(host, '{{', 2)
        })
        expect(host.value).toBe('{{')
        expect(document.querySelector('[role="listbox"]')).toBeNull()
    })

    it('候选空（row. 行外/无候选）不开浮层', () => {
        const { host } = renderHost()
        act(() => {
            type(host, '{{nope.', 7)
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
    })

    it('根上下文下钻数组（rows.）：枚举器静默空串不开浮层（不给写得出来而渲染空白的表达式）', () => {
        const { host } = renderHost()
        act(() => {
            type(host, '{{rows.', 7)
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
    })

    it('enabled 切 false（模式段切换→宿主失焦路径）浮层关', () => {
        const { view, host } = renderHost()
        act(() => {
            type(host, '{{row', 5)
        })
        expect(document.querySelector('[role="listbox"]')).not.toBeNull()

        act(() => {
            fireEvent.click(screen.getByTestId('mode'))
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
        void view
    })
})

describe('useExpressionCompletion：导航与接受', () => {
    it('↑↓ 循环高亮；Enter 接受高亮项并派发 input+change（与手工输入同路）', () => {
        const { host } = renderHost()
        const events: string[] = []
        host.addEventListener('input', () => events.push('input'))
        host.addEventListener('change', () => events.push('change'))

        act(() => {
            type(host, '{{', 2)
        })
        const options = () => [...document.querySelectorAll('[role="option"]')]
        const activeIndex = () => options().findIndex((el) => el.getAttribute('aria-selected') === 'true')
        expect(activeIndex()).toBe(0)

        act(() => {
            fireEvent.keyDown(host, { key: 'ArrowDown' })
        })
        expect(activeIndex()).toBe(1)

        act(() => {
            fireEvent.keyDown(host, { key: 'ArrowUp', preventDefault: () => undefined })
        })
        act(() => {
            fireEvent.keyDown(host, { key: 'ArrowUp', preventDefault: () => undefined })
        })
        // 首项 ↑ 绕尾
        expect(activeIndex()).toBe(options().length - 1)

        events.length = 0 // 导航段无派发；接受段的双事件从此起算
        act(() => {
            fireEvent.keyDown(host, { key: 'Enter', preventDefault: () => undefined })
        })
        // 接受后浮层关 + 宿主值含候选段 + 双事件（input 实时合步 + change 收口）
        expect(document.querySelector('[role="listbox"]')).toBeNull()
        expect(host.value.startsWith('{{')).toBe(true)
        expect(events).toEqual(['input', 'change'])
    })

    it('片段内输入 `.` 刷新候选（order. 下钻子键树）；光标离开片段（输 }}）浮层关', () => {
        const { host } = renderHost()
        act(() => {
            // 光标 8 = 尾点之后（open 片段 end = 串长）：expr 'order.' 下钻子键树
            type(host, '{{order.', 8)
        })
        const segments = [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent)
        expect(segments.join('|')).toContain('city')

        act(() => {
            // 光标 14 = 闭合外壳之后：光标离开片段 → 浮层关
            type(host, '{{order.city}}', 14)
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
    })

    it('Esc 关浮层；失焦关浮层；点外关浮层', () => {
        const { host } = renderHost()
        act(() => {
            type(host, '{{', 2)
        })
        expect(document.querySelector('[role="listbox"]')).not.toBeNull()
        act(() => {
            fireEvent.keyDown(host, { key: 'Escape', preventDefault: () => undefined })
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()

        act(() => {
            type(host, '{{', 2)
        })
        act(() => {
            fireEvent.blur(host)
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()

        act(() => {
            type(host, '{{', 2)
        })
        act(() => {
            document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
    })

    it('Ctrl/Cmd+Space 手动触发：旁路 partial 前缀过滤出全量候选', () => {
        const { host } = renderHost()
        act(() => {
            host.value = '{{ro'
            host.setSelectionRange(4, 4)
        })
        act(() => {
            fireEvent.keyDown(host, { key: ' ', ctrlKey: true, preventDefault: () => undefined })
        })
        const all = [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent)
        // full=true 不过滤：'$root' 等非 ro 前缀候选也在场
        expect(all.join('|')).toContain('$root')
    })

    it('浮层根拦 mousedown（点候选不夺焦不误关）；select 回接接受', () => {
        const { host } = renderHost()
        act(() => {
            type(host, '{{', 2)
        })
        const options = [...document.querySelectorAll('[role="option"]')]
        const first = options[0] as HTMLElement
        // 根拦 mousedown（prevent + stop）：点候选不触发 document 点外关（浮层留场）
        act(() => {
            fireEvent.mouseDown(first)
        })
        expect(document.querySelector('[role="listbox"]')).not.toBeNull()
        // 点选候选：select 上抛 → 宿主 accept 接受收口
        act(() => {
            fireEvent.click(first)
        })
        expect(document.querySelector('[role="listbox"]')).toBeNull()
        expect(host.value.startsWith('{{')).toBe(true)
    })
})
