// @vitest-environment jsdom
/**
 * HelpDialog 组件集成测试（vue 版 helpDialog.mount 测试镜像）：帮助面板两组
 * 内容与开合。
 * - 开合态来自 useShortcutsHelp() 单例（⌘/ 与状态栏按钮双入口共享）；
 * - 内容两组：注册表动作（缺省读内核注册表、按 group 分节、新条目自动出现）+
 *   内置交互静态清单；
 * - 键位符号按平台两形态（platform 注入缝：mac ⌘⇧ / win Ctrl+Shift）；
 * - 三路关闭：✕ / 遮罩点击 / Escape。浮层经 portal 挂 body，断言直接查 document。
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'

import { DEFAULT_EDITOR_SHORTCUTS, type EditorShortcutAction, type EditorShortcutBinding } from '@hankchen/canvas-editor'

import { HelpDialog } from '../../src/shared/HelpDialog'
import { useShortcutsHelp, type ShortcutsHelp } from '../../src/shared/useShortcutsHelp'

const dialogEl = (): HTMLElement | null => document.body.querySelector('[data-help-dialog]')
const rows = (selector: string): string[] =>
    Array.from(document.body.querySelectorAll(selector)).map((el) => el.textContent?.trim() ?? '')

/** hook 捕获壳：单例开合动作只能在组件体内经 hook 取得（React hook 纪律），
 *  这里渲染空探针把 api 捕到模块变量供用例驱动 */
let capturedHelp: ShortcutsHelp | null = null

function HelpProbe(): ReactNode {
    capturedHelp = useShortcutsHelp()
    return null
}

function help(): ShortcutsHelp {
    if (capturedHelp === null) throw new Error('HelpProbe 未挂载')
    return capturedHelp
}

beforeEach(() => {
    document.body.innerHTML = ''
    render(<HelpProbe />)
    hide()
    // 探针根用后即卸：多 React 根并存时 portal 容器的事件委托只挂到先到根
    // （listenToAllSupportedEvents 已挂守卫），帮助面板 portal 的点击会丢——
    // 对话框用例必须运行在单根形态
    cleanup()
})

afterEach(cleanup)


function show(): void {
    act(() => {
        help().show()
    })
}

function hide(): void {
    act(() => {
        help().close()
    })
}

function renderDialog(props: { platform?: 'mac' | 'win'; bindings?: readonly EditorShortcutBinding[] } = {}): void {
    render(
        <>
            <HelpProbe />
            <HelpDialog platform={props.platform} bindings={props.bindings} />
        </>,
    )
    hide()
}

describe('HelpDialog：开合态（useShortcutsHelp 单例）', () => {
    it('关闭态不渲染；show 开、close 关', () => {
        renderDialog()
        expect(dialogEl()).toBeNull()

        show()
        expect(dialogEl()).not.toBeNull()
        expect(dialogEl()?.getAttribute('role')).toBe('dialog')
        expect(dialogEl()?.getAttribute('aria-modal')).toBe('true')

        hide()
        expect(dialogEl()).toBeNull()
    })
})

describe('HelpDialog：内容两组', () => {
    it('注册表动作按 group 分节（节内含键位与中文短句），内置交互清单恒在', () => {
        renderDialog({ platform: 'win' })
        show()

        const sectionGroups = Array.from(document.body.querySelectorAll('[data-help-group]')).map(
            (el) => el.getAttribute('data-help-group'),
        )
        // 缺省注册表六组齐现（history/clipboard/layer/text/view/help 各有条目）
        expect(sectionGroups).toEqual(['history', 'clipboard', 'layer', 'text', 'view', 'help'])
        // 图层节含前移一层；键位行带 data-help-shortcut
        const layerRows = rows('[data-help-group="layer"] [data-help-shortcut]')
        expect(layerRows.some((row) => row.includes('前移一层'))).toBe(true)
        // 画拉建层武装四条目自动入图层节（注册表即数据，零改面板）
        expect(layerRows.some((row) => row.includes('画拉建文本层T'))).toBe(true)
        expect(layerRows.some((row) => row.includes('画拉建二维码Q'))).toBe(true)
        // 内置交互静态清单：滚轮缩放/空格平移/画拉建层/双击编辑/Esc/方向键微调/Tab 循环
        const interactions = rows('[data-help-interactions] [data-help-interaction]').join('\n')
        for (const fragment of ['滚轮', '空格', '画拉建层', '双击', 'Esc', '方向键', 'Tab']) {
            expect(interactions.includes(fragment)).toBe(true)
        }
        // 画拉建层条目带全流程语义（武装 → 画拉/点击兜底 → 自动选中文本直打）
        expect(interactions.includes('点击兜底')).toBe(true)
        expect(interactions.includes('直打')).toBe(true)
    })

    it('注册表驱动渲染：Tab 循环选层条目自动入面板（注册表即数据，零改面板）', () => {
        renderDialog({ platform: 'win' })
        show()
        const layerRows = rows('[data-help-group="layer"] [data-help-shortcut]').join('\n')
        expect(layerRows.includes('循环选下一层')).toBe(true)
        expect(layerRows.includes('Tab')).toBe(true)
        expect(layerRows.includes('Shift+Tab')).toBe(true)
    })

    it('注入缝新条目自动入面板（宿主扩展零改面板；只渲染声明的 combo，不脑补变体）', () => {
        // 注册表是唯一事实源：绑定注入缝追加的条目自动入面板（面板只消费
        // combo/label/group，不感知动作语义）
        const injected = {
            combo: { key: 'k', mod: false, shift: false },
            action: 'duplicate' as EditorShortcutAction,
            label: '创建副本（宿主键位）',
            group: 'clipboard' as const,
        }
        renderDialog({ platform: 'win', bindings: [...DEFAULT_EDITOR_SHORTCUTS, injected] })
        show()
        const clipboardRows = rows('[data-help-group="clipboard"] [data-help-shortcut]').join('\n')
        expect(clipboardRows.includes('创建副本（宿主键位）')).toBe(true)
        expect(clipboardRows.includes('Shift+K')).toBe(false) // 只渲染注入的那条，不脑补变体
    })
})

describe('HelpDialog：键位符号两形态（platform 注入缝）', () => {
    it('mac 形态：⇧⌘L / ⌘Z / ⌥⌘]', () => {
        renderDialog({ platform: 'mac' })
        show()
        const all = rows('[data-help-shortcut]').join('\n')
        expect(all.includes('⇧⌘L')).toBe(true)
        expect(all.includes('⌘Z')).toBe(true)
        expect(all.includes('⌥⌘]')).toBe(true)
        expect(all.includes('Ctrl')).toBe(false)
    })

    it('win 形态：Ctrl+Shift+L / Ctrl+Z / Ctrl+Alt+]', () => {
        renderDialog({ platform: 'win' })
        show()
        const all = rows('[data-help-shortcut]').join('\n')
        expect(all.includes('Ctrl+Shift+L')).toBe(true)
        expect(all.includes('Ctrl+Z')).toBe(true)
        expect(all.includes('Ctrl+Alt+]')).toBe(true)
        expect(all.includes('⌘')).toBe(false)
    })
})

describe('HelpDialog：三路关闭', () => {
    it('✕ 钮关闭', () => {
        renderDialog()
        show()
        // React 合成事件经 fireEvent 派发（native click() 不走根容器委托）
        const close = document.body.querySelector<HTMLElement>('[data-help-close]')
        if (close === null) throw new Error('data-help-close 未渲染')
        fireEvent.click(close)
        expect(dialogEl()).toBeNull()
    })

    it('遮罩点击关闭（面板自身点击不关）', () => {
        renderDialog()
        show()
        // React 合成事件经 fireEvent 派发（native click() 不走根容器委托）
        const overlay = document.body.querySelector<HTMLElement>('[data-help-overlay]')
        if (overlay === null) throw new Error('data-help-overlay 未渲染')
        fireEvent.pointerDown(overlay, { bubbles: true })
        expect(dialogEl()).toBeNull()

        // 再开：面板内 pointerdown 不关（只认遮罩自身）
        show()
        const panel = dialogEl()
        if (panel === null) throw new Error('帮助面板未渲染')
        fireEvent.pointerDown(panel, { bubbles: true })
        expect(dialogEl()).not.toBeNull()
    })

    it('Escape 关闭', () => {
        renderDialog()
        show()
        // window 直发监听不在 React 事件体系内：act 包裹保证更新同步提交
        act(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        })
        expect(dialogEl()).toBeNull()
    })
})
