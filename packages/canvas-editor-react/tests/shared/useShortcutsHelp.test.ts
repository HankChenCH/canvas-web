// @vitest-environment jsdom
/**
 * useShortcutsHelp 单测：快捷键帮助面板的单例开合态（模块级外部 store）。
 * 单例语义要求每次用例拿到全新模块实例：一律 vi.resetModules() + 动态导入。
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const importHook = () => import('../../src/shared/useShortcutsHelp')

afterEach(() => {
    vi.resetModules()
})

describe('useShortcutsHelp（帮助面板开合单例）', () => {
    it('单例同一性：多处调用共享同一状态', async () => {
        const { useShortcutsHelp } = await importHook()
        const a = renderHook(() => useShortcutsHelp())
        const b = renderHook(() => useShortcutsHelp())
        expect(a.result.current.open).toBe(false)
        expect(b.result.current.open).toBe(false)

        act(() => {
            b.result.current.show()
        })
        expect(a.result.current.open).toBe(true)

        act(() => {
            a.result.current.close()
        })
        expect(b.result.current.open).toBe(false)
    })

    it('toggle 往返开合', async () => {
        const { useShortcutsHelp } = await importHook()
        const { result } = renderHook(() => useShortcutsHelp())
        act(() => {
            result.current.toggle()
        })
        expect(result.current.open).toBe(true)
        act(() => {
            result.current.toggle()
        })
        expect(result.current.open).toBe(false)
    })
})
