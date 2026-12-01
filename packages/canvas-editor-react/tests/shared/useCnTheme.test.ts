// @vitest-environment jsdom
/**
 * useCnTheme 单测（react 镜像，语义对齐 vue 包同名 composable）：
 * 模块级单例（light/dark，缺省夜间）+ set/toggle；写出即同步 data-cn-theme 到
 * 目标元素（缺省 documentElement，夜间也显式写）；storageKey 传入才读写
 * localStorage（调用时初始化读、set 时写）。
 * 单例语义要求每次用例拿到全新模块实例：一律 vi.resetModules() + 动态导入。
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const importHook = () => import('../../src/shared/useCnTheme')

afterEach(() => {
    vi.resetModules()
    localStorage.clear()
    document.documentElement.removeAttribute('data-cn-theme')
})

describe('useCnTheme（编辑器日间/夜间主题状态）', () => {
    it('单例同一性：多处调用共享同一状态', async () => {
        const { useCnTheme } = await importHook()
        const a = renderHook(() => useCnTheme())
        const b = renderHook(() => useCnTheme())
        expect(a.result.current.theme).toBe('dark')
        expect(b.result.current.theme).toBe('dark')

        act(() => {
            b.result.current.set('light')
        })
        expect(a.result.current.theme).toBe('light')

        act(() => {
            a.result.current.toggle()
        })
        expect(b.result.current.theme).toBe('dark')
    })

    it('缺省夜间；初始化即同步信号（调用即写 data-cn-theme，夜间也显式写）', async () => {
        const { useCnTheme } = await importHook()
        renderHook(() => useCnTheme())
        expect(document.documentElement.getAttribute('data-cn-theme')).toBe('dark')
    })

    it('set 写信号到默认 target（documentElement），toggle 往返', async () => {
        const { useCnTheme } = await importHook()
        const { result } = renderHook(() => useCnTheme())
        act(() => {
            result.current.set('light')
        })
        expect(document.documentElement.getAttribute('data-cn-theme')).toBe('light')
        expect(result.current.theme).toBe('light')

        act(() => {
            result.current.toggle()
        })
        expect(document.documentElement.getAttribute('data-cn-theme')).toBe('dark')
    })

    it('target 注入缝：信号写到注入元素而非缺省 html', async () => {
        const { useCnTheme } = await importHook()
        const host = document.createElement('div')
        document.body.appendChild(host)
        const { result } = renderHook(() =>
            useCnTheme({ target: () => host }),
        )
        expect(host.getAttribute('data-cn-theme')).toBe('dark')
        expect(document.documentElement.hasAttribute('data-cn-theme')).toBe(false)

        act(() => {
            result.current.set('light')
        })
        expect(host.getAttribute('data-cn-theme')).toBe('light')
        host.remove()
    })

    it('storageKey 持久化：set 时写入，新调用初始化读回', async () => {
        const { useCnTheme } = await importHook()
        const first = renderHook(() => useCnTheme({ storageKey: 'cn-theme-test' }))
        act(() => {
            first.result.current.set('light')
        })
        expect(localStorage.getItem('cn-theme-test')).toBe('light')

        const second = renderHook(() => useCnTheme({ storageKey: 'cn-theme-test' }))
        expect(second.result.current.theme).toBe('light')
    })

    it('非法存值静默忽略：单例状态不被污染、不抛错', async () => {
        localStorage.setItem('cn-theme-bogus', 'bogus')
        const { useCnTheme } = await importHook()
        const { result } = renderHook(() => useCnTheme({ storageKey: 'cn-theme-bogus' }))
        expect(result.current.theme).toBe('dark')
    })
})
