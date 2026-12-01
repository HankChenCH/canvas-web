/**
 * shortcutsHelp 展示侧纯函数测试（react 镜像）：键位符号按平台渲染（期望值 =
 * 内核注册表声明的独立事实源：undo = mod+z → mac ⌘Z / win Ctrl+Z）、平台侦测
 * 三源拼串、武装提示常量文案。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ARM_LAYER_CREATE_HINT, detectShortcutPlatform, shortcutActionLabel } from '../../src/shared/shortcutsHelp'

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('shortcutsHelp（键位展示纯函数）', () => {
    it('shortcutActionLabel：mac 用 ⌥⇧⌘ 符号系，win 用 Ctrl/Shift/Alt 文本系', () => {
        expect(shortcutActionLabel('undo', 'mac')).toBe('⌘Z')
        expect(shortcutActionLabel('undo', 'win')).toBe('Ctrl+Z')
    })

    it('shortcutActionLabel：帮助键位 ⌘/ 直查注册表渲染', () => {
        expect(shortcutActionLabel('helpShortcuts', 'mac')).toBe('⌘/')
    })

    it('detectShortcutPlatform：三源拼串含 mac 形态 → mac；未知 → win', () => {
        vi.stubGlobal('navigator', { platform: 'MacIntel' })
        expect(detectShortcutPlatform()).toBe('mac')

        vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh) …' })
        expect(detectShortcutPlatform()).toBe('mac')

        vi.stubGlobal('navigator', { platform: 'Win32' })
        expect(detectShortcutPlatform()).toBe('win')

        vi.stubGlobal('navigator', {})
        expect(detectShortcutPlatform()).toBe('win')
    })

    it('ARM_LAYER_CREATE_HINT：面板新增项与层型快捷键两入口共用的同一句', () => {
        expect(ARM_LAYER_CREATE_HINT).toBe('画拉或点击落层，Esc 取消')
    })
})
