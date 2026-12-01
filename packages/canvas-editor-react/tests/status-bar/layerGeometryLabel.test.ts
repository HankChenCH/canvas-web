/**
 * formatLayerGeometry 状态栏坐标尺寸读数（vue 版同例镜像）：小数取整保读数稳定、
 * 锚点九宫中文徽标。期望值来自已知字面量与手算算例。
 */
import { describe, expect, it } from 'vitest'

import type { Anchor } from '@hankchen/canvas-editor'

import { formatLayerGeometry } from '../../src/status-bar/layerGeometryLabel'

describe('formatLayerGeometry（状态栏坐标尺寸读数）', () => {
    it('整数坐标与解析盒直出，锚点中文徽标收尾', () => {
        expect(
            formatLayerGeometry({ x: 0, y: 0, anchor: 'top-left' }, { width: 100, height: 50 }),
        ).toBe('x=0 y=0 · 100×50 · 左上锚')
    })

    it('浮点取整（Math.round half-up）：120.4→120、80.6→81', () => {
        expect(
            formatLayerGeometry({ x: 120.4, y: 80.6, anchor: 'bottom-right' }, { width: 100.4, height: 50.5 }),
        ).toBe('x=120 y=81 · 100×51 · 右下锚')
    })

    it.each([
        { anchor: 'top' as Anchor, want: '中上' },
        { anchor: 'top-right' as Anchor, want: '右上' },
        { anchor: 'left' as Anchor, want: '左中' },
        { anchor: 'center' as Anchor, want: '正中' },
        { anchor: 'right' as Anchor, want: '右中' },
        { anchor: 'bottom-left' as Anchor, want: '左下' },
        { anchor: 'bottom' as Anchor, want: '中下' },
    ])('锚点 $anchor → $want 锚', ({ anchor, want }) => {
        expect(formatLayerGeometry({ x: 1, y: 2, anchor }, { width: 3, height: 4 })).toContain(`${want}锚`)
    })
})
