import { describe, expect, it } from 'vitest'

import type { Canvas } from '@hankchen/canvas'

import { hitTest } from '../../src/spatial/hitTest'
import { cellLayer, imageLayer, qrLayer, rowLayer, tableLayer, textLayer } from '../support/fixtures'

const doc = (layers: Canvas['layers']): Canvas => ({ width: 2400, height: 1500, background: null, layers })

describe('叠放次序：数组尾（视觉最上层）优先', () => {
    const canvas = doc([
        imageLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
        textLayer({ position: { anchor: 'top-left', x: 50, y: 0 }, shape: { width: 100, height: 100 } }),
    ])

    it('重叠区命中数组尾（后画在上）', () => {
        expect(hitTest(canvas, 75, 50)).toEqual(['layers', 1])
    })

    it('仅底层覆盖处命中底层', () => {
        expect(hitTest(canvas, 25, 50)).toEqual(['layers', 0])
    })

    it('都未覆盖返回 null；零尺寸图层不可命中', () => {
        expect(hitTest(canvas, 200, 50)).toBeNull()
        expect(hitTest(doc([textLayer({ shape: { width: 0, height: 100 } })]), 10, 10)).toBeNull()
    })
})

describe('表格下钻：格内容 → 格 → 行 → 表，逐级回退', () => {
    /** 表 (96,1120) 600×300，行 90/110（下余 100px 表自留区），行零双格 300 宽、首格含内容 */
    const canvas = doc([
        tableLayer(
            [
                rowLayer(
                    [
                        cellLayer(
                            textLayer({ shape: { width: 100, height: 40 }, position: { anchor: 'top-left', x: 5, y: 5 } }),
                            { shape: { width: 300, height: 90 } },
                        ),
                        cellLayer(null, { shape: { width: 300, height: 90 } }),
                    ],
                    { shape: { width: 600, height: 90 } },
                ),
                rowLayer([cellLayer(null, { shape: { width: 300, height: 110 } })], { shape: { width: 600, height: 110 } }),
            ],
            { shape: { width: 600, height: 300 }, position: { anchor: 'top-left', x: 96, y: 1120 } },
        ),
    ])

    it('点格内容命中内容层', () => {
        expect(hitTest(canvas, 150, 1140)).toEqual(['layers', 0, 'rows', 0, 'cells', 0, 'content'])
    })

    it('点格内空白处命中该格', () => {
        expect(hitTest(canvas, 350, 1180)).toEqual(['layers', 0, 'rows', 0, 'cells', 0])
    })

    it('相邻格边界归右格（半开区间，一格一点）', () => {
        expect(hitTest(canvas, 396, 1140)).toEqual(['layers', 0, 'rows', 0, 'cells', 1])
    })

    it('行外/格外的表自留区命中表本身', () => {
        expect(hitTest(canvas, 396, 1370)).toEqual(['layers', 0])
    })

    it('表外返回 null', () => {
        expect(hitTest(canvas, 90, 1125)).toBeNull()
    })
})

describe('负溢出图层可命中（命中不钳位到画布边界）', () => {
    const canvas = doc([
        textLayer({ position: { anchor: 'top-left', x: -50, y: -20 }, shape: { width: 100, height: 50 } }),
        qrLayer({ position: { anchor: 'top-left', x: 2380, y: 1460 }, shape: { width: 120, height: 120 } }),
    ])

    it('左上负偏移溢出画布外的部分可命中', () => {
        expect(hitTest(canvas, -30, 5)).toEqual(['layers', 0])
    })

    it('右下溢出画布外的部分可命中', () => {
        expect(hitTest(canvas, 2470, 1520)).toEqual(['layers', 1])
    })
})

describe('底图命中豁免（工票 16，spec「渲染与交互」2026-09-27）：全幅底层退出画布命中面', () => {
    const fullBleed = () => imageLayer({ shape: { width: 2400, height: 1500 } })

    it('全幅底层：画布内任意点不再命中（点它 = 取消选中）', () => {
        expect(hitTest(doc([fullBleed()]), 1200, 1000)).toBeNull()
    })

    it('其上叠放的普通层照常命中，豁免区仍返回 null', () => {
        const canvas = doc([
            fullBleed(),
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 100, height: 100 } }),
        ])
        expect(hitTest(canvas, 150, 150)).toEqual(['layers', 1])
        expect(hitTest(canvas, 1200, 1000)).toBeNull()
    })

    it('非全幅底层照常命中（普通元素可点可拖）', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
        ])
        expect(hitTest(canvas, 50, 50)).toEqual(['layers', 0])
    })

    it('中叠全幅层照常命中（只豁免数组头，不豁免中叠全幅层）', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            imageLayer({ shape: { width: 2400, height: 1500 } }),
        ])
        expect(hitTest(canvas, 1200, 1000)).toEqual(['layers', 1])
    })

    it('底层负溢出但覆盖画布仍豁免（溢出画布外的部分同层不命中）', () => {
        const canvas = doc([
            imageLayer({
                position: { anchor: 'top-left', x: -50, y: -40 },
                shape: { width: 2500, height: 1600 },
            }),
        ])
        expect(hitTest(canvas, 1200, 1000)).toBeNull()
        expect(hitTest(canvas, -30, -20)).toBeNull()
    })

    it('全幅底表自身豁免，行/格/格内容照常可命中（子树下钻不受影响）', () => {
        const canvas = doc([
            tableLayer(
                [
                    rowLayer(
                        [
                            cellLayer(
                                textLayer({
                                    shape: { width: 100, height: 40 },
                                    position: { anchor: 'top-left', x: 5, y: 5 },
                                }),
                                { shape: { width: 150, height: 90 } },
                            ),
                            cellLayer(null, { shape: { width: 150, height: 90 } }),
                        ],
                        { shape: { width: 600, height: 90 } },
                    ),
                ],
                { shape: { width: 2400, height: 1500 } },
            ),
        ])
        expect(hitTest(canvas, 75, 35)).toEqual(['layers', 0, 'rows', 0, 'cells', 0, 'content'])
        expect(hitTest(canvas, 200, 35)).toEqual(['layers', 0, 'rows', 0, 'cells', 1])
        expect(hitTest(canvas, 450, 35)).toEqual(['layers', 0, 'rows', 0])
        expect(hitTest(canvas, 1200, 1000)).toBeNull()
    })
})

describe('隐藏层命中过滤（layer-panel-ux 工单 10）：visible=false 根层整子树退出命中面', () => {
    it('隐藏顶层不被命中：点其区域穿透命中下方可见层', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            textLayer({
                visible: false,
                position: { anchor: 'top-left', x: 50, y: 0 },
                shape: { width: 100, height: 100 },
            }),
        ])
        expect(hitTest(canvas, 75, 50)).toEqual(['layers', 0]) // 重叠区穿透到底层
        expect(hitTest(canvas, 120, 50)).toBeNull() // 仅隐藏层覆盖处无命中
    })

    it('隐藏表格整子树不可命中：行/格/格内容随根层一起退出', () => {
        const canvas = doc([
            tableLayer(
                [
                    rowLayer(
                        [
                            cellLayer(
                                textLayer({
                                    shape: { width: 100, height: 40 },
                                    position: { anchor: 'top-left', x: 5, y: 5 },
                                }),
                                { shape: { width: 150, height: 90 } },
                            ),
                        ],
                        { shape: { width: 300, height: 90 } },
                    ),
                ],
                { visible: false, shape: { width: 300, height: 200 }, position: { anchor: 'top-left', x: 96, y: 1120 } },
            ),
        ])
        expect(hitTest(canvas, 75, 35 + 1120)).toBeNull() // 格内容
        expect(hitTest(canvas, 200, 35 + 1120)).toBeNull() // 格
        expect(hitTest(canvas, 200, 150 + 1120)).toBeNull() // 表自留区
    })

    it('隐藏的全幅底层不命中（整层跳过含垫底层，与可见性语义一致返回 null）', () => {
        const canvas = doc([imageLayer({ visible: false, shape: { width: 2400, height: 1500 } })])
        expect(hitTest(canvas, 1200, 1000)).toBeNull()
    })

    it('中叠隐藏层不遮挡：上下可见层各自照常命中', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            imageLayer({ visible: false, position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 2400, height: 1500 } }),
            textLayer({ position: { anchor: 'top-left', x: 50, y: 0 }, shape: { width: 100, height: 100 } }),
        ])
        expect(hitTest(canvas, 25, 50)).toEqual(['layers', 0])
        expect(hitTest(canvas, 75, 50)).toEqual(['layers', 2])
        expect(hitTest(canvas, 1200, 1000)).toBeNull()
    })
})

describe('锁定层命中过滤（canvas-web-layer-lock 工单 01）：locked 根层整子树退出命中面，与 visible 同门', () => {
    it('锁定顶层不被命中：重叠区穿透命中下方层，仅锁定层覆盖处无命中', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            textLayer({ position: { anchor: 'top-left', x: 50, y: 0 }, shape: { width: 100, height: 100 } }),
        ])
        const locked = [['layers', 1] as const]
        expect(hitTest(canvas, 75, 50, undefined, { lockedPaths: locked })).toEqual(['layers', 0])
        expect(hitTest(canvas, 120, 50, undefined, { lockedPaths: locked })).toBeNull()
        // 未传锁定集合（缺省）行为同现状：照常命中
        expect(hitTest(canvas, 120, 50)).toEqual(['layers', 1])
    })

    it('锁定表格整子树不可命中：行/格/格内容随根层一起退出', () => {
        const canvas = doc([
            tableLayer(
                [
                    rowLayer(
                        [
                            cellLayer(
                                textLayer({
                                    shape: { width: 100, height: 40 },
                                    position: { anchor: 'top-left', x: 5, y: 5 },
                                }),
                                { shape: { width: 150, height: 90 } },
                            ),
                        ],
                        { shape: { width: 300, height: 90 } },
                    ),
                ],
                { shape: { width: 300, height: 200 }, position: { anchor: 'top-left', x: 96, y: 1120 } },
            ),
        ])
        const locked = [['layers', 0] as const]
        expect(hitTest(canvas, 75, 35 + 1120, undefined, { lockedPaths: locked })).toBeNull() // 格内容
        expect(hitTest(canvas, 200, 35 + 1120, undefined, { lockedPaths: locked })).toBeNull() // 格
        expect(hitTest(canvas, 200, 150 + 1120, undefined, { lockedPaths: locked })).toBeNull() // 表自留区
    })

    it('锁定与 visible 叠加：两过滤同层不冲突，异层各自退出', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            textLayer({ visible: false, position: { anchor: 'top-left', x: 50, y: 0 }, shape: { width: 100, height: 100 } }),
        ])
        // 顶层既隐藏又锁定：两门任一都整层退出
        expect(hitTest(canvas, 120, 50, undefined, { lockedPaths: [['layers', 1] as const] })).toBeNull()
        // 锁定底层：其区域穿透为 null（顶层已隐藏），隐藏过滤照常生效
        expect(hitTest(canvas, 25, 50, undefined, { lockedPaths: [['layers', 0] as const] })).toBeNull()
    })

    it('与底图豁免叠加：锁定的全幅底表整子树退出（锁优先于「豁免只跳自身盒」）', () => {
        const fullBleedTable = () =>
            tableLayer(
                [
                    rowLayer(
                        [
                            cellLayer(
                                textLayer({
                                    shape: { width: 100, height: 40 },
                                    position: { anchor: 'top-left', x: 5, y: 5 },
                                }),
                                { shape: { width: 150, height: 90 } },
                            ),
                        ],
                        { shape: { width: 600, height: 90 } },
                    ),
                ],
                { shape: { width: 2400, height: 1500 } },
            )
        // 未锁：豁免只跳自身盒，行/格/格内容照常可命中（既有语义）
        expect(hitTest(doc([fullBleedTable()]), 75, 35)).toEqual(['layers', 0, 'rows', 0, 'cells', 0, 'content'])
        // 锁定：整子树退出命中面
        expect(hitTest(doc([fullBleedTable()]), 75, 35, undefined, { lockedPaths: [['layers', 0] as const] })).toBeNull()

        // 锁定全幅底图 + 上方普通层：上方照常命中，底图区域为 null
        const stacked = doc([
            imageLayer({ shape: { width: 2400, height: 1500 } }),
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 100, height: 100 } }),
        ])
        const lockedBg = { lockedPaths: [['layers', 0] as const] }
        expect(hitTest(stacked, 150, 150, undefined, lockedBg)).toEqual(['layers', 1])
        expect(hitTest(stacked, 1200, 1000, undefined, lockedBg)).toBeNull()
    })
})

describe('最小命中面（极小图层选中工单 20261231-b162）：屏幕域扩张矩形 ∪ 原矩形包含', () => {
    /** 1×1 极小层 @ (100,100)：zoom 1 时扩张 6 场景 px → 命中带 [94,107] */
    const tinyCanvas = () =>
        doc([textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 1, height: 1 } })])

    it('未传视口缩放保持精确矩形包含：扩张区不命中（既有调用缺省行为不变）', () => {
        expect(hitTest(tinyCanvas(), 103, 100)).toBeNull()
        expect(hitTest(tinyCanvas(), 100, 100)).toEqual(['layers', 0]) // 原盒照常命中
    })

    it('屏幕上小于 6px 命中面的图层：其扩张面内的点击可命中，带外不命中', () => {
        expect(hitTest(tinyCanvas(), 103, 100, undefined, { zoom: 1 })).toEqual(['layers', 0])
        expect(hitTest(tinyCanvas(), 110, 100, undefined, { zoom: 1 })).toBeNull() // 右界 100+1+6 = 107
    })

    it('扩张量按视口缩放折算：zoom 2 → 场景命中带收紧到 ±3', () => {
        expect(hitTest(tinyCanvas(), 103, 100, undefined, { zoom: 2 })).toEqual(['layers', 0]) // 右界 104
        expect(hitTest(tinyCanvas(), 106, 100, undefined, { zoom: 2 })).toBeNull()
    })

    it('最小命中像素可注入：0 关闭扩张、12 加宽命中带', () => {
        expect(hitTest(tinyCanvas(), 103, 100, undefined, { zoom: 1, minHitScreenPx: 0 })).toBeNull()
        expect(hitTest(tinyCanvas(), 110, 100, undefined, { zoom: 1, minHitScreenPx: 12 })).toEqual(['layers', 0])
    })

    it('两小层扩张命中重叠：取盒中心距命中点最近者', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 1, height: 1 } }),
            textLayer({ position: { anchor: 'top-left', x: 110, y: 100 }, shape: { width: 1, height: 1 } }),
        ])
        // 中心 100.5 / 110.5：点 105 距左层 √(4.5²+0.5²)、距右层 √(5.5²+0.5²) → 左层
        expect(hitTest(canvas, 105, 100, undefined, { zoom: 1 })).toEqual(['layers', 0])
        expect(hitTest(canvas, 106, 100, undefined, { zoom: 1 })).toEqual(['layers', 1])
    })

    it('中心距同距落视觉序：数组尾（视觉最上层）胜', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 1, height: 1 } }),
            textLayer({ position: { anchor: 'top-left', x: 110, y: 100 }, shape: { width: 1, height: 1 } }),
        ])
        // 点 105.5 距两中心均 √(5²+0.5²)：严格更小才替换 → 先遍历的数组尾胜出
        expect(hitTest(canvas, 105.5, 100, undefined, { zoom: 1 })).toEqual(['layers', 1])
    })

    it('精确包含优先于他层扩张命中：原盒被点中的层不被近心扩张面夺走', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 0, y: 0 }, shape: { width: 100, height: 100 } }),
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 1, height: 1 } }),
        ])
        // (97,97) 在大层原盒内、亦在小层扩张面内：精确遍历先行命中大层
        expect(hitTest(canvas, 97, 97, undefined, { zoom: 1 })).toEqual(['layers', 0])
    })

    it('锁定层扩张面同样退出命中面（穿透不变）；隐藏层同门', () => {
        expect(hitTest(tinyCanvas(), 103, 100, undefined, { zoom: 1, lockedPaths: [['layers', 0]] })).toBeNull()
        expect(hitTest(doc([textLayer({ visible: false, position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 1, height: 1 } })]), 103, 100, undefined, { zoom: 1 })).toBeNull()
    })

    it('底图豁免不受扩张影响：全幅底层自身盒扩张面不命中', () => {
        const canvas = doc([imageLayer({ shape: { width: 2400, height: 1500 } })])
        expect(hitTest(canvas, 5, 5, undefined, { zoom: 1 })).toBeNull()
    })

    it('零尺寸图层经扩张仍不可命中', () => {
        const canvas = doc([textLayer({ shape: { width: 0, height: 100 } })])
        expect(hitTest(canvas, 3, 50, undefined, { zoom: 1 })).toBeNull()
    })
})

describe('命中面参与门（评审修复）：任一维屏幕尺寸低于命中面才参与扩张', () => {
    it('任一维已达命中面的大层不参与扩张：近缘 5px 空点不命中（取消选中既有面回归）', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 100, height: 80 } }),
        ])
        expect(hitTest(canvas, 150, 140, undefined, { zoom: 1 })).toEqual(['layers', 0]) // 原盒内照常命中
        expect(hitTest(canvas, 205, 140, undefined, { zoom: 1 })).toBeNull() // 右缘外 5px 空点：不因扩张被选中
    })

    it('细长条（300×1）短边侧外 3px 可命中：任一维低于命中面即获扩张（FR-2 主诉场景）', () => {
        const canvas = doc([
            textLayer({ position: { anchor: 'top-left', x: 100, y: 100 }, shape: { width: 300, height: 1 } }),
        ])
        expect(hitTest(canvas, 250, 104, undefined, { zoom: 1 })).toEqual(['layers', 0]) // 底缘（短边侧）外 3px
        expect(hitTest(canvas, 250, 120, undefined, { zoom: 1 })).toBeNull() // 命中带外（短边扩张界 107）
    })
})
