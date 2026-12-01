// @vitest-environment jsdom
/**
 * useTransientFeedback 单测：状态栏瞬时反馈单例（show 后 TTL 自动清空、替换前条
 * 重置计时、clear 立即清）。单例语义要求每次用例拿到全新模块实例：
 * 一律 vi.resetModules() + 动态导入；TTL 用假时钟驱动（可重复确定）。
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** 与实现共享的瞬时驻留时长口径：4 秒（vue 包 useTransientFeedback 同值） */
const FEEDBACK_TTL_MS = 4000

const importHook = () => import('../../src/shared/useTransientFeedback')

beforeEach(() => {
    vi.useFakeTimers()
})

afterEach(() => {
    vi.resetModules()
    vi.useRealTimers()
})

describe('useTransientFeedback（瞬时反馈单例）', () => {
    it('缺省无文案；show 后可读，TTL 后自动清空', async () => {
        const { useTransientFeedback } = await importHook()
        const { result } = renderHook(() => useTransientFeedback())
        expect(result.current.message).toBe('')

        act(() => {
            result.current.show('上传不可用')
        })
        expect(result.current.message).toBe('上传不可用')

        act(() => {
            vi.advanceTimersByTime(FEEDBACK_TTL_MS - 1)
        })
        expect(result.current.message).toBe('上传不可用')

        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(result.current.message).toBe('')
    })

    it('连续 show 替换前一条并重置驻留计时；clear 立即清', async () => {
        const { useTransientFeedback } = await importHook()
        const { result } = renderHook(() => useTransientFeedback())

        act(() => {
            result.current.show('第一条')
        })
        act(() => {
            vi.advanceTimersByTime(3000)
        })
        act(() => {
            result.current.show('第二条')
        })
        expect(result.current.message).toBe('第二条')

        // 距第二条 3999ms 时仍在驻留（计时已重置），再 1ms 才清
        act(() => {
            vi.advanceTimersByTime(FEEDBACK_TTL_MS - 1)
        })
        expect(result.current.message).toBe('第二条')
        act(() => {
            vi.advanceTimersByTime(1)
        })
        expect(result.current.message).toBe('')

        act(() => {
            result.current.show('第三条')
        })
        act(() => {
            result.current.clear()
        })
        expect(result.current.message).toBe('')
    })
})
