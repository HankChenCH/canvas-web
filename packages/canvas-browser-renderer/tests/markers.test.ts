import { decodeGraph } from '@hankchen/canvas'

import { describe, expect, it } from 'vitest'

import { drawResourceMarkers, failedMarkerGeometry } from '../src/markers'
import { fontResourceKey, imageResourceKey, qrResourceKey } from '../src/materializer'
import type { ResourceState } from '../src/materializer'

/** 录制用假 2D 上下文：只记路径与描边调用（标识是纯矢量笔画，无像素语义） */
function recordingMarkerCtx() {
    const ops: Array<{ call: string; args: unknown[] }> = []
    const ctx = {
        beginPath: () => ops.push({ call: 'beginPath', args: [] }),
        moveTo: (...args: unknown[]) => ops.push({ call: 'moveTo', args }),
        lineTo: (...args: unknown[]) => ops.push({ call: 'lineTo', args }),
        stroke: () => ops.push({ call: 'stroke', args: [] }),
        strokeRect: (...args: unknown[]) => ops.push({ call: 'strokeRect', args }),
        set strokeStyle(v: string) {
            ops.push({ call: 'strokeStyle', args: [v] })
        },
        set lineWidth(v: number) {
            ops.push({ call: 'lineWidth', args: [v] })
        },
    }
    return { ops, ctx: ctx as unknown as CanvasRenderingContext2D }
}

describe('drawResourceMarkers：覆盖层的物化状态标识', () => {
    it('pending 画灰叉、failed 画红叉加红框，done/无状态不画', () => {
        const doc = decodeGraph({
            canvas: { width: 200, height: 100 },
            layers: [
                { type: 'ImageLayer', spec: { shape: { width: 40, height: 30 } }, data: { value: 'pending.png' } },
                { type: 'ImageLayer', spec: { shape: { width: 40, height: 30 }, position: { x: 50, y: 0 } }, data: { value: 'failed.png' } },
                { type: 'ImageLayer', spec: { shape: { width: 40, height: 30 }, position: { x: 100, y: 0 } }, data: { value: 'done.png' } },
                { type: 'TextLayer', spec: { shape: { width: 40, height: 20 }, fontFamily: { font: 'https://fonts.example.com/pending.ttf', fontSize: 12 } }, data: { value: '文' } },
                { type: 'QrCodeLayer', spec: { shape: { width: 20, height: 20 }, position: { x: 150, y: 0 } }, data: { value: 'pending-qr' } },
            ],
        })
        const state: ResourceState = {
            [imageResourceKey('pending.png')]: { status: 'pending' },
            [imageResourceKey('failed.png')]: { status: 'failed', error: 'could not get remote file(failed.png)' },
            [imageResourceKey('done.png')]: { status: 'done' },
            [fontResourceKey('https://fonts.example.com/pending.ttf')]: { status: 'pending' },
            [qrResourceKey('pending-qr')]: { status: 'pending' },
        }

        const { ops, ctx } = recordingMarkerCtx()
        drawResourceMarkers(ctx, doc, state)

        const strokes = ops.filter(({ call }) => call === 'stroke')
        expect(strokes).toHaveLength(4) // pending 图/字体/QR 三叉 + failed 一叉

        // 每个叉 = beginPath + 两条对角线 + stroke，灰 rgba / 红 #ef4444
        const styles = ops.filter(({ call }) => call === 'strokeStyle').map(({ args }) => args[0])
        expect(styles).toContain('rgba(100, 116, 139, 0.6)')
        expect(styles).toContain('#ef4444')

        // failed 叉的坐标取图层盒对角（(50,0) 起 40×30）
        const diagonals = ops.filter(({ call }) => call === 'moveTo' || call === 'lineTo')
        expect(diagonals).toContainEqual({ call: 'moveTo', args: [50, 0] })
        expect(diagonals).toContainEqual({ call: 'lineTo', args: [90, 30] })
        expect(diagonals).toContainEqual({ call: 'moveTo', args: [90, 0] })
        expect(diagonals).toContainEqual({ call: 'lineTo', args: [50, 30] })
        // failed 红框：内缩 1px 的描边盒
        expect(ops).toContainEqual({ call: 'strokeRect', args: [51, 1, 38, 28] })
    })

    it('done 或缺失状态的图层零笔画（占位盒归内容层，覆盖层不打扰）', () => {
        const doc = decodeGraph({
            canvas: { width: 100, height: 100 },
            layers: [
                { type: 'ImageLayer', spec: { shape: { width: 40, height: 30 } }, data: { value: 'done.png' } },
                { type: 'QrCodeLayer', spec: { shape: { width: 20, height: 20 } }, data: { value: '' } },
                { type: 'TextLayer', spec: { shape: { width: 40, height: 20 }, fontFamily: { font: '3', fontSize: 12 } }, data: { value: '内置' } },
            ],
        })
        const { ops, ctx } = recordingMarkerCtx()
        drawResourceMarkers(ctx, doc, {
            [imageResourceKey('done.png')]: { status: 'done' },
        })
        expect(ops).toEqual([])
    })
})

describe('失败标识保底折算（极小盒红框与叉臂按 6px 屏幕保底）', () => {
    /** 手算算例的最小盒字面（决策纯函数只消费盒几何，不问图层其余面） */
    const boxAt = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })

    it('正常盒（屏幕尺寸 ≥ 保底值）：绘制盒取原盒，红框内缩 1px（既有行为回归）', () => {
        const geometry = failedMarkerGeometry(boxAt(50, 0, 40, 30), 1)
        expect(geometry.box).toEqual(boxAt(50, 0, 40, 30))
        expect(geometry.frame).toEqual(boxAt(51, 1, 38, 28))
    })

    it('极小盒 zoom 1：3×3 盒（屏幕 3px < 6px）红框与叉臂按 6px 屏保底居中折算', () => {
        const geometry = failedMarkerGeometry(boxAt(10, 10, 3, 3), 1)
        // 中心 (11.5, 11.5) 不动，两维都抬到保底 6px：盒起点 11.5 − 3 = 8.5
        expect(geometry.box).toEqual(boxAt(8.5, 8.5, 6, 6))
        // 保底盒大于图层盒：红框全尺寸呈现（内缩 1px 会把 6px 又缩回 4px，保底失效）
        expect(geometry.frame).toEqual(boxAt(8.5, 8.5, 6, 6))
    })

    it('远缩放 zoom 0.1：40×30 文档盒（屏幕 4×3px）折算为 60×60 场景盒（保底/zoom）', () => {
        const geometry = failedMarkerGeometry(boxAt(0, 0, 40, 30), 0.1)
        // 保底 6px 屏 = 60 场景；中心 (20, 15) 不动：起点 (20−30, 15−30)
        expect(geometry.box).toEqual(boxAt(-10, -15, 60, 60))
        expect(geometry.frame).toEqual(boxAt(-10, -15, 60, 60))
    })

    it('单维度低于保底只放大该维度（2×30 盒 zoom 1：宽抬到 6，高保持 30）', () => {
        const geometry = failedMarkerGeometry(boxAt(0, 0, 2, 30), 1)
        expect(geometry.box).toEqual(boxAt(-2, 0, 6, 30))
        expect(geometry.frame).toEqual(boxAt(-2, 0, 6, 30))
    })

    it('绘制接线：极小失败盒 zoom 1 画 6×6 全尺寸红框与跨保底盒对角叉', () => {
        const doc = decodeGraph({
            canvas: { width: 100, height: 100 },
            layers: [
                { type: 'ImageLayer', spec: { shape: { width: 3, height: 3 }, position: { x: 10, y: 10 } }, data: { value: 'tiny.png' } },
            ],
        })
        const { ops, ctx } = recordingMarkerCtx()
        drawResourceMarkers(ctx, doc, {
            [imageResourceKey('tiny.png')]: { status: 'failed', error: 'could not get remote file(tiny.png)' },
        }, 1)

        const diagonals = ops.filter(({ call }) => call === 'moveTo' || call === 'lineTo')
        // 叉跨越保底盒 (8.5,8.5,6,6) 的两条对角线（屏上叉臂 6√2px ≥ 6px 保底）
        expect(diagonals).toContainEqual({ call: 'moveTo', args: [8.5, 8.5] })
        expect(diagonals).toContainEqual({ call: 'lineTo', args: [14.5, 14.5] })
        expect(diagonals).toContainEqual({ call: 'moveTo', args: [14.5, 8.5] })
        expect(diagonals).toContainEqual({ call: 'lineTo', args: [8.5, 14.5] })
        // 红框全尺寸（保底优先于避让内缩）
        expect(ops).toContainEqual({ call: 'strokeRect', args: [8.5, 8.5, 6, 6] })
    })

    it('pending 灰叉不参与保底（zoom 极小时占位叉随盒缩放，失败态才保底）', () => {
        const doc = decodeGraph({
            canvas: { width: 100, height: 100 },
            layers: [
                { type: 'ImageLayer', spec: { shape: { width: 3, height: 3 }, position: { x: 10, y: 10 } }, data: { value: 'pending.png' } },
            ],
        })
        const { ops, ctx } = recordingMarkerCtx()
        drawResourceMarkers(ctx, doc, {
            [imageResourceKey('pending.png')]: { status: 'pending' },
        }, 0.1)
        // 占位叉仍跨原盒对角（10,10)→(13,13)，未被保底折算
        expect(ops).toContainEqual({ call: 'moveTo', args: [10, 10] })
        expect(ops).toContainEqual({ call: 'lineTo', args: [13, 13] })
    })
})
