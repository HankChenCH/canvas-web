// @vitest-environment jsdom
/**
 * createRafScheduler（绑定层注入物）测试：rAF 回调投递与取消（内核 FrameScheduler
 * 形状——同步调度器契约的帧源侧最小网；合帧语义由内核自身测试锁定）。
 */
import { describe, expect, it, vi } from 'vitest'

import { createRafScheduler } from '../../src/canvas/scheduler'

describe('createRafScheduler（rAF 帧源适配）', () => {
    it('回调经 requestAnimationFrame 投递一次', () => {
        const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb(0)
            return 1
        })
        const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
        const callback = vi.fn()
        const scheduler = createRafScheduler()
        scheduler(callback)

        expect(callback).toHaveBeenCalledTimes(1)
        expect(raf).toHaveBeenCalledTimes(1)

        scheduler(callback)() // 取消函数
        expect(cancel).toHaveBeenCalledWith(1)
        vi.restoreAllMocks()
    })
})
