// @vitest-environment jsdom
/**
 * useDataSourceSchema / useDataSourceSchemaRejection：schema 声明切片桥（react
 * useSyncExternalStore 接线，vue 版 useDataSourceSchema 测试镜像）：
 * - 注入/清除（ui.dataSourceSchema 分支）同步两桥；
 * - 拒绝详情与声明成对置换（被拒呈现面）；
 * - 打开文档（doc 分支）不触动（声明随会话，openDocument 不重置）；
 * - 卸载注销订阅幂等。
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { useDataSourceSchema, useDataSourceSchemaRejection } from '../../src/shared/useDataSourceSchema'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
    return editor
}

const sampleSchema = {
    type: 'object' as const,
    properties: {
        orderNo: { type: 'string', description: '订单编号' },
        order: { type: 'object', properties: { items: { type: 'array' } } },
    },
}

describe('useDataSourceSchema（schema 声明切片桥）', () => {
    it('初始快照 = 当前声明（缺省 null）；注入/清除随 ui.dataSourceSchema 分支同步', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useDataSourceSchema(editor))
        expect(result.current).toBeNull()

        act(() => {
            editor.setDataSourceSchema(sampleSchema)
        })
        expect(result.current).not.toBeNull()
        expect(result.current?.type).toBe('object')

        act(() => {
            editor.setDataSourceSchema(null)
        })
        expect(result.current).toBeNull()
    })

    it('拒绝注入时声明切片落 null（声明与拒绝成对置换）', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useDataSourceSchema(editor))
        act(() => {
            // 开放映射被 ADR 0020 契约拒绝：声明切片同步为 null
            editor.setDataSourceSchema({
                type: 'object',
                properties: { name: { type: 'string' } },
                additionalProperties: true,
            })
        })
        expect(result.current).toBeNull()
    })

    it('打开文档（doc 分支）不重置声明（声明随会话）', () => {
        const editor = makeEditor()
        act(() => {
            editor.setDataSourceSchema(sampleSchema)
        })
        const { result } = renderHook(() => useDataSourceSchema(editor))
        expect(result.current).not.toBeNull()

        act(() => {
            editor.openDocument({ width: 100, height: 80, background: null, layers: [] })
        })
        expect(result.current).not.toBeNull()
    })

    it('卸载注销订阅：退订幂等', () => {
        const editor = makeEditor()
        const subscribeSpy = vi.spyOn(editor, 'subscribe')
        const { unmount } = renderHook(() => useDataSourceSchema(editor))
        const unsubscribe = subscribeSpy.mock.results[0]?.value
        if (unsubscribe === undefined) throw new Error('subscribe 未被调用')
        unmount()
        expect(() => unsubscribe()).not.toThrow()
    })
})

describe('useDataSourceSchemaRejection（声明拒绝详情桥）', () => {
    it('缺省 null；被拒注入后带明细，恢复合法声明回落 null', () => {
        const editor = makeEditor()
        const { result } = renderHook(() => useDataSourceSchemaRejection(editor))
        expect(result.current).toBeNull()

        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { name: { type: 'string' } },
                additionalProperties: true,
            })
        })
        expect(result.current).not.toBeNull()
        expect(JSON.stringify(result.current)).toContain('additionalProperties')

        act(() => {
            editor.setDataSourceSchema({
                type: 'object',
                properties: { orderNo: { type: 'string' } },
            })
        })
        expect(result.current).toBeNull()
    })
})
