/**
 * 八柄缩放手势（工单 07）：beginResize/resizeTo/endResize 会话 API。
 *
 * - 几何：对缘固定、minSize 钳位不翻转（spatial/resize 纯函数，见其测试）；
 * - 写回：目标盒反解 position（锚点偏移随新尺寸重算）+ 尺寸字段写入，写后经
 *   renormalize + canonicalize 表格强同步（updateSpec 同门）；
 * - auto 采纳（工单验收项 2）：被拖轴带 autoWidth/autoHeight 标志时，首个位移
 *   事务把解析尺寸落地为声明值并清标志（改尺寸标志语义，不冻结非拖轴）；
 * - 吸附（工单验收项 3）：移动缘对吸附轴求位（拖动同一条轴集合缝），修正并入
 *   同一 mergeKey 事务，命中轴回写 ui.snapAxes 供吸附线呈现；
 * - 历史：一次手势的全部位移并成一步（mergeKey 'resize'），undo 一次回手势前。
 */
import { describe, expect, it } from 'vitest'

import { decodeGraph, type Canvas, type ImageLayer, type Layer, type LayerBox, type TableLayer } from '@hankchen/canvas'

import { EditorSession, type FrameScheduler } from '../../src/session/editor'
import { cellLayer, imageLayer, qrLayer, rowLayer, shapeWire, tableLayer, textLayer, wireNode } from '../support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

const docWith = (...layers: Layer[]): Canvas => ({ width: 800, height: 600, background: null, layers })

const makeSession = (layers: Layer[]): EditorSession => {
    const session = new EditorSession({ scheduleFrame: nullScheduler })
    session.openDocument(docWith(...layers))
    return session
}

describe('beginResize：守卫', () => {
    it('未打开文档 / 路径不可解析：拒绝', () => {
        const session = new EditorSession({ scheduleFrame: nullScheduler })
        expect(session.beginResize(['layers', 0], 'se', 0, 0)).toBe(false)
        session.openDocument(docWith(textLayer()))
        expect(session.beginResize(['layers', 9], 'se', 0, 0)).toBe(false)
    })

    it('锁定子树：拒绝（与拖动起点同一 isLocked 门）', () => {
        const session = makeSession([textLayer()])
        session.toggleLayerLock(['layers', 0])
        expect(session.beginResize(['layers', 0], 'se', 0, 0)).toBe(false)
    })

    it('角色不可缩放轴：行上拒绝横向柄、放行纵向柄', () => {
        const session = makeSession([tableLayer([rowLayer([cellLayer(textLayer({ priority: 10 }))])])])
        expect(session.beginResize(['layers', 0, 'rows', 0], 'e', 0, 0)).toBe(false)
        expect(session.beginResize(['layers', 0, 'rows', 0], 's', 0, 0)).toBe(true)
    })

    it('拖动会话进行中拒绝开缩放；缩放会话进行中拒绝开拖动', () => {
        const session = makeSession([textLayer()])
        expect(session.beginDrag(['layers', 0], 0, 0)).toBe(true)
        expect(session.beginResize(['layers', 0], 'se', 0, 0)).toBe(false)
        session.endDrag()
        expect(session.beginResize(['layers', 0], 'se', 0, 0)).toBe(true)
        expect(session.beginDrag(['layers', 0], 0, 0)).toBe(false)
        session.endResize()
        expect(session.beginDrag(['layers', 0], 0, 0)).toBe(true)
    })

    it('会话态住 ui 分支：beginResize 记录路径/柄/起点/起始盒，不进历史', () => {
        const session = makeSession([textLayer()])
        expect(session.beginResize(['layers', 0], 'se', 5, 6)).toBe(true)
        const gesture = session.store.ui.resize
        expect(gesture).not.toBeNull()
        expect(gesture!.path).toEqual(['layers', 0])
        expect(gesture!.handle).toBe('se')
        expect(gesture!.startScene).toEqual({ x: 5, y: 6 })
        expect(gesture!.startBox).toMatchObject({ x: 0, y: 0, width: 100, height: 50 })
        expect(session.store.history).toHaveLength(0)
    })
})

describe('resizeHandleAt：会话级柄命中查询', () => {
    it('选中框柄面命中（半径屏幕 6px 折算）；非选中态返回 null', () => {
        const session = makeSession([textLayer({ shape: { width: 200, height: 120 } })])
        session.setSelection(['layers', 0])
        expect(session.resizeHandleAt(200, 120)).toBe('se') // se 柄中心 (200,120)
        expect(session.resizeHandleAt(400, 400)).toBeNull()
        session.setSelection(null)
        expect(session.resizeHandleAt(200, 120)).toBeNull()
    })
})

describe('极小图层柄聚合（gizmo 与柄命中共用一条柄集缝）', () => {
    it('选中盒屏幕尺寸低于阈值 16px：柄集解析返回仅右下单柄', () => {
        const session = makeSession([textLayer({ shape: { width: 127, height: 50 } })])
        session.store.setViewport({ x: 0, y: 0, zoom: 0.125 }) // 屏幕长边 127×0.125 = 15.875 < 16
        expect(session.resizeHandlesAt(['layers', 0])).toEqual(['se'])
    })

    it('跨阈值双向由同一判定驱动：放大恢复八柄、缩小再聚合', () => {
        const session = makeSession([textLayer({ shape: { width: 127, height: 50 } })])
        session.store.setViewport({ x: 0, y: 0, zoom: 1 })
        expect(session.resizeHandlesAt(['layers', 0])).toHaveLength(8)
        session.store.setViewport({ x: 0, y: 0, zoom: 0.125 })
        expect(session.resizeHandlesAt(['layers', 0])).toEqual(['se'])
        session.store.setViewport({ x: 0, y: 0, zoom: 1 })
        expect(session.resizeHandlesAt(['layers', 0])).toHaveLength(8)
    })

    it('聚合态柄命中面随柄集折叠：右下柄可命中、被折叠的柄不再命中', () => {
        const session = makeSession([textLayer({ shape: { width: 127, height: 50 } })])
        session.setSelection(['layers', 0])
        session.store.setViewport({ x: 0, y: 0, zoom: 0.125 }) // 命中半径 6/0.125 = 48 场景
        expect(session.resizeHandleAt(127, 50)).toBe('se')
        // n 柄中心 (63.5, 0) 精确命中距离为零，只因柄集折叠而不命中
        expect(session.resizeHandleAt(63.5, 0)).toBeNull()
    })
})

describe('聚合态单柄拖拽 = 等比缩放（宽高同比例）', () => {
    /** 10×5（2:1）盒 @ zoom 0.125：屏幕 1.25×0.625，聚合态 */
    const makeTinySession = (layer: Layer = textLayer({ shape: { width: 10, height: 5 } })): EditorSession => {
        const session = makeSession([layer])
        session.store.setViewport({ x: 0, y: 0, zoom: 0.125 })
        return session
    }

    it('文本层聚合态拖右下单柄：宽驱动、高按起始比例派生（10×5 拖 (25,5) → 35×18）', () => {
        const session = makeTinySession()
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(25, 5) // dx 25 ≥ dy 5 → 宽驱动：宽 35、高 round(35×5/10) = 18
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 35, height: 18 })
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 0, width: 35, height: 18 })
    })

    it('聚合态等比与层型无关：图片层不按 Shift 同样等比（10×5 拖 (5,30) 高驱动 → 70×35）', () => {
        const session = makeTinySession(imageLayer({ shape: { width: 10, height: 5 } }))
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(5, 30) // dy 30 > dx 5 → 高驱动：高 35、宽 round(35×10/5) = 70
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 70, height: 35 })
    })

    it('聚合态判定在手势起点一次性定死：拖拽中视口不变，Undo 一步还原', () => {
        const session = makeTinySession()
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(10, 2)
        session.resizeTo(25, 5)
        expect(session.store.history).toHaveLength(1)
        session.endResize()
        session.undo()
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 10, height: 5 })
    })

    it('聚合态不接收非右下柄手势（柄集折叠 = 手势面同门）：n 柄拒绝', () => {
        const session = makeTinySession()
        expect(session.beginResize(['layers', 0], 'n', 0, 0)).toBe(false)
        expect(session.beginResize(['layers', 0], 'se', 0, 0)).toBe(true)
    })

    it('非聚合态（屏幕尺寸达阈值）同一拖拽保持自由缩放既有语义：宽高各自随位移', () => {
        const session = makeSession([textLayer({ shape: { width: 10, height: 5 } })])
        session.store.setViewport({ x: 0, y: 0, zoom: 4 }) // 屏幕 40×20 ≥ 16：非聚合
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(25, 5)
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 35, height: 10 })
    })

    it('零维盒无比例可参照：聚合阈值内也回落自由缩放（宽高各自随位移）', () => {
        const session = makeSession([imageLayer({ shape: { width: 0, height: 0 } })])
        session.store.setViewport({ x: 0, y: 0, zoom: 0.125 })
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(25, 5)
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 25, height: 5 })
    })
})

describe('resizeTo：根层写回（position 反解 + 尺寸落地）', () => {
    it('e 柄：宽随位移，左缘不动（top-left 锚 position.x 不变）', () => {
        const session = makeSession([textLayer()])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(30, 0) // dx = 30 → 宽 130
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.width).toBe(130)
        expect(layer.position).toMatchObject({ x: 0, y: 0 })
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 0, width: 130, height: 50 })
    })

    it('w 柄：左缘随位移、右缘固定（position.x 补偿锚点）', () => {
        const session = makeSession([textLayer({ position: { anchor: 'top-left', x: 100, y: 40 } })])
        session.beginResize(['layers', 0], 'w', 100, 40)
        session.resizeTo(140, 40) // 左缘 100 → 140，右缘 200 固定 → 宽 60
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 140, y: 40, width: 60, height: 50 })
    })

    it('n 柄：上缘随位移、下缘固定', () => {
        const session = makeSession([textLayer({ position: { anchor: 'top-left', x: 0, y: 100 } })])
        session.beginResize(['layers', 0], 'n', 0, 100)
        session.resizeTo(0, 120) // 上缘 100 → 120，下缘 150 固定 → 高 30
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 120, height: 30 })
    })

    it('center 锚角柄：盒左/上缘固定、尺寸增大，position 反解吸收锚点偏移变化', () => {
        const session = makeSession([
            imageLayer({ position: { anchor: 'center', x: 0, y: 0 }, shape: { width: 100, height: 50 } }),
        ])
        // center 锚：盒 = ((800−100)/2, (600−50)/2) = (350, 275)
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 350, y: 275, width: 100, height: 50 })
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(50, 25)
        const box: LayerBox | null = session.layerBoxAt(['layers', 0])
        expect(box).toMatchObject({ x: 350, y: 275, width: 150, height: 75 })
    })

    it('minSize 钳位透传：e 柄拖过对缘停在 1px、不翻转', () => {
        const session = makeSession([textLayer()])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(-500, 0)
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.width).toBe(1)
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, width: 1 })
    })
})

describe('resizeTo：auto 标志采纳（工单验收项 2）', () => {
    it('autoWidth 文本层拖 e 柄：解析宽落地为声明宽、标志关闭', () => {
        const session = makeSession([textLayer({ shape: { autoWidth: true, width: 0 } })])
        const startBox = session.layerBoxAt(['layers', 0])!
        expect(startBox.width).toBeGreaterThan(0) // 自然宽在盒上生效
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(50, 0) // dx = 50 → 宽 = 自然宽 + 50
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.autoWidth).toBe(false)
        expect(layer.shape.width).toBe(startBox.width + 50)
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ width: startBox.width + 50 })
    })

    it('autoWidth 文本层拖 s 柄：宽轴未被拖，标志保持、自然宽不冻结', () => {
        const session = makeSession([textLayer({ shape: { autoWidth: true, width: 0 } })])
        session.beginResize(['layers', 0], 's', 0, 0)
        session.resizeTo(0, 50) // dy = 50 → 高 = 50 + 50 = 100
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.autoWidth).toBe(true)
        expect(layer.shape.height).toBe(100)
    })

    it('autoHeight 文本层拖 s 柄：解析高落地为声明高、标志关闭，undo 一次双还原', () => {
        const session = makeSession([textLayer({ shape: { autoHeight: true, height: 0 }, autowrap: true })])
        const startBox = session.layerBoxAt(['layers', 0])!
        session.beginResize(['layers', 0], 's', 0, 0)
        session.resizeTo(0, 30) // dy = 30 → 高 = 解析高 + 30
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.autoHeight).toBe(false)
        expect(layer.shape.height).toBe(startBox.height + 30)
        session.undo()
        const restored = session.store.doc!.layers[0]!
        expect(restored.shape.autoHeight).toBe(true)
        expect(restored.shape.height).toBe(0)
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ height: startBox.height })
    })

    it('QR 纵轴 auto：拖 e 柄只写宽，高随宽保持正方形（从动轴不采纳不吸附）', () => {
        const session = makeSession([qrLayer({ shape: { width: 80, height: 0, autoHeight: true } })])
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ width: 80, height: 80 })
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(40, 0) // dx = 40 → 宽 120
        const layer = session.store.doc!.layers[0]!
        expect(layer.shape.autoHeight).toBe(true) // 从动轴标志不动
        expect(layer.shape.width).toBe(120)
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 0, width: 120, height: 120 })
    })
})

describe('resizeTo：吸附（工单验收项 3）', () => {
    /** 吸附源（盒 100,100 起 100×50）+ 缩放层（盒 0,0 起 100×50） */
    const makePairSession = (): EditorSession =>
        makeSession([
            textLayer({ priority: 20, position: { anchor: 'top-left', x: 100, y: 100 } }),
            textLayer({ priority: 10 }),
        ])

    it('e 柄右缘拖近源层右缘：宽被修正吸到同缘，命中轴回显', () => {
        const session = makePairSession()
        session.beginResize(['layers', 1], 'e', 0, 0)
        session.resizeTo(120, 0) // 右缘暂定 220，距源右缘 200 在阈值外 → 不吸
        expect(session.store.doc!.layers[1]!.shape.width).toBe(220)
        expect(session.listSnapAxes()).toEqual([])
        session.resizeTo(102, 0) // 右缘暂定 202，距 200 在阈值 6 内 → 修正 −2
        expect(session.store.doc!.layers[1]!.shape.width).toBe(200)
        expect(session.listSnapAxes()).toEqual([{ orientation: 'vertical', position: 200, source: 'layer' }])
    })

    it('吸附只修正被拖缘：w 柄左缘吸到源层右缘，右缘严格不动', () => {
        const session = makeSession([
            textLayer({ priority: 20, position: { anchor: 'top-left', x: 100, y: 100 } }),
            textLayer({ priority: 10, position: { anchor: 'top-left', x: 195, y: 0 } }),
        ])
        session.beginResize(['layers', 1], 'w', 195, 0) // 起点取左缘场景 x
        session.resizeTo(198, 0) // 左缘暂定 198，距源右缘 200 在阈值内 → 修正 +2
        const layer = session.store.doc!.layers[1]!
        expect(layer.shape.width).toBe(95)
        expect(session.layerBoxAt(['layers', 1])).toMatchObject({ x: 200, width: 95 })
        expect(session.listSnapAxes()).toEqual([{ orientation: 'vertical', position: 200, source: 'layer' }])
    })

    it('屏幕 6px 阈值按缩放换算：zoom=2 时场景阈值收紧到 3', () => {
        const session = makePairSession()
        session.store.setViewport({ x: 0, y: 0, zoom: 2 })
        session.beginResize(['layers', 1], 'e', 0, 0)
        session.resizeTo(104, 0) // 右缘 204，场景距 4 > 3 → 不吸
        expect(session.store.doc!.layers[1]!.shape.width).toBe(204)
        session.resizeTo(102, 0) // 右缘 202，场景距 2 ≤ 3 → 吸
        expect(session.store.doc!.layers[1]!.shape.width).toBe(200)
    })

    it('endResize 清命中轴并闭合合并（同键后续事务另起一步）', () => {
        const session = makePairSession()
        session.beginResize(['layers', 1], 'e', 0, 0)
        session.resizeTo(102, 0)
        session.endResize()
        expect(session.listSnapAxes()).toEqual([])
        expect(session.store.ui.resize).toBeNull()
        expect(session.store.history[0]!.mergeKey).toBeNull()
    })
})

describe('resizeTo：历史合并（工单验收项 4 的合步同门）', () => {
    it('一次手势的全部位移并成一步，undo 一次回手势前', () => {
        const session = makeSession([textLayer()])
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(110, 60)
        session.resizeTo(120, 70)
        session.resizeTo(130, 80)
        expect(session.store.history).toHaveLength(1)
        session.endResize()
        session.undo()
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 100, height: 50 })
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 0 })
    })

    it('缩放会话进行中微调空转（防插入事务拆分开放中的合并步）', () => {
        const session = makeSession([textLayer()])
        session.setSelection(['layers', 0])
        session.beginResize(['layers', 0], 'se', 0, 0)
        expect(session.nudge(1, 1)).toBe(false)
        session.endResize()
        expect(session.nudge(1, 1)).toBe(true)
    })
})

describe('resizeTo：表格强同步（updateSpec 同门）', () => {
    it('根表 e 柄改宽：行宽随表宽同步', () => {
        const session = makeSession([
            tableLayer([rowLayer([cellLayer(textLayer({ priority: 10 })), cellLayer(textLayer({ priority: 10 }))])]),
        ])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(50, 0) // dx = 50 → 表宽 150
        const table = session.store.doc!.layers[0] as TableLayer
        expect(table.shape.width).toBe(150)
        for (const row of table.rows) {
            expect(row.shape.width).toBe(150)
        }
    })

    it('行 s 柄收缩到最高格以下：行高被「行高取最高格」不变量顶回', () => {
        const session = makeSession([
            tableLayer([rowLayer([cellLayer(textLayer({ priority: 10, shape: { height: 50 } }))])]),
        ])
        session.beginResize(['layers', 0, 'rows', 0], 's', 0, 0)
        session.resizeTo(0, -30) // 想缩到 20 < 格高 50
        const row = (session.store.doc!.layers[0] as TableLayer).rows[0]!
        expect(row.shape.height).toBe(50)
    })
})

describe('resizeTo：嵌套路径写回（position 反解须减父级原点）', () => {
    /**
     * 模板表置于非零原点 (100,80)：表 320×120，模板行 320×60，两格 160×60，
     * 格 0 带文本内容（160×20）。position 反解的坐标面基准——盒对 position 线性
     * （box = 父级原点 + 锚点偏移 + position），嵌套路径的父级原点非零，绝对
     * 目标盒坐标不得直写相对 position。
     */
    const templateLayersAtOrigin = (): Layer[] =>
        decodeGraph({
            canvas: { width: 800, height: 600 },
            layers: [
                wireNode('TableLayer', shapeWire(320, 120), {
                    priority: 10,
                    data: { rowsPath: 'order.items' },
                    template: wireNode('TableRowTemplate', shapeWire(320, 60), {
                        cells: [
                            wireNode('TableCellLayer', shapeWire(160, 60), {
                                content: wireNode('TextLayer', shapeWire(160, 20), {}),
                            }),
                            wireNode('TableCellLayer', shapeWire(160, 60), { content: null }),
                        ],
                    }),
                }, { position: { x: 100, y: 80, position: 'top-left' } }),
            ],
        }).layers.slice()

    it('模板格内容 s 柄增高：position 保持格内相对值、盒顶缘固定', () => {
        const session = makeSession(templateLayersAtOrigin())
        const path = ['layers', 0, 'template', 'cells', 0, 'content'] as const
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 80, width: 160, height: 20 })
        session.beginResize(path, 's', 180, 100)
        session.resizeTo(180, 130) // dy = 30 → 高 50
        const table = session.store.doc!.layers[0] as unknown as {
            template: { cells: { content: { position: { x: number; y: number }; shape: { height: number } } }[] }
        }
        expect(table.template.cells[0]!.content!.position).toEqual({ anchor: 'top-left', x: 0, y: 0 })
        expect(table.template.cells[0]!.content!.shape.height).toBe(50)
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 80, width: 160, height: 50 })
    })

    it('模板格 e 柄增宽：格 position 不被污染、内容宽随格同步', () => {
        const session = makeSession(templateLayersAtOrigin())
        const path = ['layers', 0, 'template', 'cells', 0] as const
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 80, width: 160, height: 60 })
        session.beginResize(path, 'e', 260, 110)
        session.resizeTo(300, 110) // dx = 40 → 格宽 200
        const table = session.store.doc!.layers[0] as unknown as {
            template: {
                cells: { position: { x: number; y: number }; shape: { width: number }; content: { shape: { width: number } } | null }[]
            }
        }
        expect(table.template.cells[0]!.position).toEqual({ anchor: 'top-left', x: 0, y: 0 })
        expect(table.template.cells[0]!.shape.width).toBe(200)
        expect(table.template.cells[0]!.content!.shape.width).toBe(200)
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 80, width: 200, height: 60 })
    })

    it('V1 行 s 柄增高（表在非零原点、非首行）：行 position 保持零、盒顶缘固定', () => {
        const session = makeSession([
            tableLayer(
                [
                    rowLayer([cellLayer(textLayer({ priority: 10 }))], { shape: { height: 60 } }),
                    rowLayer([cellLayer(textLayer({ priority: 10 }))], { shape: { height: 60 } }),
                ],
                { position: { anchor: 'top-left', x: 100, y: 80 } },
            ),
        ])
        const path = ['layers', 0, 'rows', 1] as const
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 140, width: 100, height: 60 })
        session.beginResize(path, 's', 150, 200)
        session.resizeTo(150, 230) // dy = 30 → 高 90
        const row = (session.store.doc!.layers[0] as TableLayer).rows[1]!
        expect(row.position).toEqual({ anchor: 'top-left', x: 0, y: 0 })
        expect(session.layerBoxAt(path)).toMatchObject({ x: 100, y: 140, width: 100, height: 90 })
    })
})

// resizeTo Shift 等比一组自 nextLayerRatio.test.ts 迁入（canvas-web-preset-submenu
// 工单 01）：建层比例槽退役后此处仍是槽无关的既有行为面——参照**当前盒**实际
// 宽高比，与武装预设载荷（钳橡皮筋的生效档）分立互不干扰。
describe('resizeTo Shift 等比（仅图片层）', () => {
    it('e 柄：宽驱动、高按当前盒比例派生（100×50 拖 30 → 130×65）', () => {
        const session = makeSession([imageLayer()])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(30, 999, true)
        const layer = session.store.doc!.layers[0] as ImageLayer
        expect(layer.shape).toMatchObject({ width: 130, height: 65 })
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 0, y: 0, width: 130, height: 65 })
    })

    it('s 柄：高驱动、宽派生（100×50 拖 20 → 140×70）', () => {
        const session = makeSession([imageLayer()])
        session.beginResize(['layers', 0], 's', 0, 0)
        session.resizeTo(999, 20, true)
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 140, height: 70 })
    })

    it('角柄驱动轴 = 位移较大轴：2:1 盒 dx=40 dy=10 宽驱动、dx=10 dy=40 高驱动', () => {
        const session = makeSession([imageLayer({ shape: { width: 200, height: 100 } })])
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(40, 10, true) // 宽驱动：宽 240、高 round(240×100/200)=120
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 240, height: 120 })
        session.endResize()

        const other = makeSession([imageLayer({ shape: { width: 200, height: 100 } })])
        other.beginResize(['layers', 0], 'se', 0, 0)
        other.resizeTo(10, 40, true) // 高驱动：高 140、宽 round(140×2)=280
        expect(other.store.doc!.layers[0]!.shape).toMatchObject({ width: 280, height: 140 })
    })

    it('w/n 柄对缘固定：尺寸派生同门、x/y 随新尺寸回推', () => {
        const session = makeSession([imageLayer({ position: { anchor: 'top-left', x: 100, y: 40 } })])
        session.beginResize(['layers', 0], 'w', 100, 40)
        session.resizeTo(140, 40, true) // 左缘 100→140、右缘 200 固定 → 宽 60、高 30
        expect(session.layerBoxAt(['layers', 0])).toMatchObject({ x: 140, y: 40, width: 60, height: 30 })
    })

    it('参照当前盒实际比例：改过的 2:1 盒 Shift 缩放保持 2:1（非工厂 4:3）', () => {
        const session = makeSession([imageLayer({ shape: { width: 200, height: 100 } })])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(60, 0, true) // 宽 260 → 高 130
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 260, height: 130 })
    })

    it('零维盒 Shift 空转：回落自由缩放（柄聚合后零维盒唯一可抓 se，宽高各自随位移）', () => {
        const session = makeSession([imageLayer({ shape: { width: 0, height: 0 } })])
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(130, 999, true)
        // 高恰为 999（位移原值）证明 Shift 未进等比派生（0 比例无参照）
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 130, height: 999 })
    })

    it('非图片层 Shift 空转：TextLayer 自由缩放现状（宽 130 高 80 不派生）', () => {
        const session = makeSession([textLayer({ shape: { width: 100, height: 80 } })])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(30, 0, true)
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 130, height: 80 })
    })

    it('不按 Shift 的图片层缩放照旧自由（shift 缺省 false）', () => {
        const session = makeSession([imageLayer({ shape: { width: 100, height: 50 } })])
        session.beginResize(['layers', 0], 'e', 0, 0)
        session.resizeTo(30, 999)
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 130, height: 50 })
    })

    it('最小钳位随动：驱动轴钳到 1 后派生轴按钳后驱动维跟随', () => {
        const session = makeSession([imageLayer({ shape: { width: 100, height: 100 } })])
        session.beginResize(['layers', 0], 'se', 0, 0)
        session.resizeTo(-300, -1000, true) // 高驱动 raw < 0 → 钳 1，宽 = 1
        expect(session.store.doc!.layers[0]!.shape).toMatchObject({ width: 1, height: 1 })
    })

    it('吸附只在驱动轴移动缘：垂直缘命中平移不破比例；派生底缘贴轴不吸', () => {
        // 源层右缘 435（垂直轴）：e 柄拖动缘 440 吸到 435 → dx 修正 −5 → 宽 135、高 68（round(67.5) half-up）
        const snapped = makeSession([
            textLayer({ priority: 20, position: { anchor: 'top-left', x: 335, y: 0 } }),
            imageLayer({ priority: 30, position: { anchor: 'top-left', x: 300, y: 300 } }),
        ])
        snapped.beginResize(['layers', 1], 'e', 400, 325)
        snapped.resizeTo(440, 360, true)
        expect(snapped.store.doc!.layers[1]!.shape).toMatchObject({ width: 135, height: 68 })
        expect(snapped.listSnapAxes()).toEqual([{ orientation: 'vertical', position: 435, source: 'layer' }])

        // 源层底缘 370 = 派生底缘落点：派生轴不独立吸附 → 高恰 70、无水平命中轴
        const derived = makeSession([
            textLayer({ priority: 20, shape: { width: 100, height: 100 }, position: { anchor: 'top-left', x: 0, y: 270 } }),
            imageLayer({ priority: 30, position: { anchor: 'top-left', x: 300, y: 300 } }),
        ])
        derived.beginResize(['layers', 1], 'e', 400, 325)
        derived.resizeTo(440, 360, true)
        expect(derived.store.doc!.layers[1]!.shape).toMatchObject({ width: 140, height: 70 })
        expect(derived.listSnapAxes()).toEqual([])
    })
})
