/**
 * formatLayerPath 状态栏选中路径读数（工单 14 状态栏 vue 版同例镜像）：期望值
 * 全部来自已知字面量（vue 页同款读数），不用实现同款逻辑算期望。
 */
import { describe, expect, it } from 'vitest'

import type { LayerPath } from '@hankchen/canvas-editor'

import { formatLayerPath } from '../../src/status-bar/layerPathLabel'

describe('formatLayerPath（状态栏选中路径读数）', () => {
    it.each([
        { path: ['layers', 1] as LayerPath, want: '图层 1' },
        { path: ['layers', 0] as LayerPath, want: '图层 0' },
        { path: ['layers', 1, 'rows', 0, 'cells', 2, 'content'] as LayerPath, want: '图层 1 · 行 0 · 格 2 · 格内容' },
        { path: ['layers', 2, 'rows', 3] as LayerPath, want: '图层 2 · 行 3' },
        { path: ['layers', 2, 'rows', 3, 'cells', 0] as LayerPath, want: '图层 2 · 行 3 · 格 0' },
        { path: ['layers', 0, 'template'] as LayerPath, want: '图层 0 · 行模板' },
        { path: ['layers', 0, 'template', 'cells', 1, 'content'] as LayerPath, want: '图层 0 · 行模板 · 格 1 · 格内容' },
    ])('$path → $want', ({ path, want }) => {
        expect(formatLayerPath(path)).toBe(want)
    })
})
