import { describe, expect, it, vi } from 'vitest'

import { EditorSession, type FrameScheduler, type OverlayPaintArgs } from '@hankchen/canvas-editor'

import { drawCreateRubberBand } from '../../src/canvas/createBand'

const nullScheduler: FrameScheduler = () => () => {}

/** mockCtx 替身的记录面类型（路径拼合断言另记 move/arc 序列） */
type MockCtx = CanvasRenderingContext2D & {
    calls: string[]
    dashes: number[][]
    lineWidths: number[]
    fonts: string[]
    texts: string[]
    moves: number[][]
    arcs: number[][]
}

/**
 * 纯对象 ctx 替身：记录关键笔画调用（gizmo.test 同款思路，另记虚线/文本/气泡）。
 * measureText 按当前字号定比返回（真实度量随 font 缩放，zoom 折算断言的确定性
 * 基准：宽度 = 字号 × 4）。
 */
function mockCtx() {
    const calls: string[] = []
    const dashes: number[][] = []
    const lineWidths: number[] = []
    const fonts: string[] = []
    const texts: string[] = []
    const moves: number[][] = []
    const arcs: number[][] = []
    let fontPx = 0
    return {
        calls,
        dashes,
        lineWidths,
        fonts,
        texts,
        moves,
        arcs,
        canvas: { width: 600, height: 400 },
        setLineDash(segments: number[]) {
            dashes.push([...segments])
        },
        fillRect(...args: number[]) {
            calls.push(`fill:${args.join(',')}`)
        },
        strokeRect(...args: number[]) {
            calls.push(`stroke:${args.join(',')}`)
        },
        beginPath() {
            calls.push('beginPath')
        },
        moveTo(x: number, y: number) {
            moves.push([x, y])
            calls.push('move')
        },
        arc(...args: number[]) {
            arcs.push([...args])
            calls.push('arc')
        },
        closePath() {
            calls.push('closePath')
        },
        roundRect(...args: number[]) {
            calls.push(`round:${args.join(',')}`)
        },
        fill() {
            calls.push('fillPath')
        },
        fillText(text: string, x: number, y: number) {
            texts.push(text)
            calls.push(`text:${text}@${x},${y}`)
        },
        measureText() {
            return { width: fontPx * 4 }
        },
        set lineWidth(v: number) {
            lineWidths.push(v)
        },
        set font(v: string) {
            fonts.push(v)
            fontPx = Number.parseFloat(v)
        },
    } as unknown as MockCtx
}

/** 无 roundRect 的旧引擎替身（ADR 0002 半实现表面 mock 同精神）：记录面同款 */
function mockCtxWithoutRoundRect(): MockCtx {
    const ctx = mockCtx() as unknown as Record<string, unknown>
    delete ctx.roundRect
    return ctx as unknown as MockCtx
}

/** 每例独立会话（手势会话态有互斥残留，不复用共享实例） */
function newSession(): EditorSession {
    const session = new EditorSession({ scheduleFrame: nullScheduler })
    session.openDocument({ width: 2400, height: 1500, background: null, layers: [] })
    return session
}

const argsAt = (session: EditorSession, zoom: number): OverlayPaintArgs => ({
    viewport: { x: 0, y: 0, zoom },
    dpr: 1,
    doc: session.store.doc,
})

/** 武装 + 画出到 (toX,toY) 的橡皮筋会话（吸附轴空集 = 纯两点正规化） */
function bandTo(
    session: EditorSession,
    type: Parameters<EditorSession['armLayerCreate']>[0],
    toX: number,
    toY: number,
): void {
    session.armLayerCreate(type)
    session.beginLayerCreate(100, 100)
    session.createTo(toX, toY)
}

describe('drawCreateRubberBand（画拉橡皮筋呈现：虚线矩形 + 半透明底 + W×H 气泡）', () => {
    it('无画拉会话零笔画', () => {
        const session = newSession()
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))
        expect(ctx.calls).toEqual([])
        expect(ctx.dashes).toEqual([])
        expect(ctx.texts).toEqual([])
    })

    it('零尺寸矩形（按下未动）零笔画——不出现 0 × 0 气泡', () => {
        const session = newSession()
        session.armLayerCreate('TextLayer')
        session.beginLayerCreate(100, 100)
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))
        expect(ctx.calls).toEqual([])
    })

    it('橡皮筋：半透明底 + 虚线矩形（线宽/虚线屏幕恒定）+ 气泡挂右下角随矩形', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140) // rect (100,100) 80×40
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        expect(ctx.calls).toEqual([
            'fill:100,100,80,40', // 半透明底
            'stroke:100,100,80,40', // 虚线矩形
            'beginPath',
            'round:186,146,56,17,3', // 气泡：右下角 + 6px 间隙，度量 44 + 12 内边距 × 11 + 6
            'fillPath',
            'text:80 × 40@192,154.5', // 中线基线：bx + padX, by + boxH/2
        ])
        expect(ctx.dashes).toEqual([[4, 3], []]) // 虚线设置后复位
        expect(ctx.lineWidths).toEqual([1]) // 1 css px 屏幕恒定
        expect(ctx.fonts).toEqual(['11px system-ui, sans-serif']) // 场景字号 = css px / zoom
    })

    it('zoom 折算：线宽/虚线/字号/间隙全部 / zoom，屏幕观感恒定（gizmo 柄同口径）', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140)
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 2))

        expect(ctx.calls).toEqual([
            'fill:100,100,80,40',
            'stroke:100,100,80,40',
            'beginPath',
            'round:183,143,28,8.5,1.5', // 场景单位减半：间隙 3、度量 22 + 6、盒 28×8.5、圆角 1.5
            'fillPath',
            'text:80 × 40@186,147.25',
        ])
        expect(ctx.dashes).toEqual([[2, 1.5], []])
        expect(ctx.lineWidths).toEqual([0.5])
        expect(ctx.fonts).toEqual(['5.5px system-ui, sans-serif'])
    })

    it('气泡文本随会话 rect（含 QR 钳方与浮点取整）：W × H 直读求位产物', () => {
        const session = newSession()
        bandTo(session, 'QrCodeLayer', 180, 140) // QR 钳 height := width → 80×80
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))
        expect(ctx.texts).toEqual(['80 × 80'])

        const session2 = newSession()
        bandTo(session2, 'TextLayer', 180.4, 140.6) // 浮点 rect 80.4×40.6 → 取整读数
        const ctx2 = mockCtx()
        drawCreateRubberBand(ctx2, session2, argsAt(session2, 1))
        expect(ctx2.texts).toEqual(['80 × 41'])
    })
})

describe('气泡贴缘翻转：矩形右/下缘越出画布视口时翻到矩形内侧（FR-5，钳位先例三段决策）', () => {
    /** 有视口尺寸的会话（翻转/钳制的边界输入：surface 600×400） */
    function newSessionWithSurface(): EditorSession {
        const session = newSession()
        session.setSurfaceSize(600, 400)
        return session
    }

    it('气泡盒越出视口右缘（矩形右缘 580 尚在界内、外侧挂不下）：翻到矩形内侧，纵向照常挂外侧', () => {
        const session = newSessionWithSurface()
        bandTo(session, 'TextLayer', 580, 140) // rect (100,100) 480×40；视口右缘 600
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        // 外侧 586+56 = 642 > 600 → 翻内侧：右缘 = 580−6 → boxX = 518（518+56 = 574
        // ≤ 600 放得下）；纵向 146+17 = 163 ≤ 400 放得下不翻
        expect(ctx.calls).toEqual([
            'fill:100,100,480,40',
            'stroke:100,100,480,40',
            'beginPath',
            'round:518,146,56,17,3',
            'fillPath',
            'text:480 × 40@524,154.5',
        ])
    })

    it('矩形下缘越出视口下缘：气泡翻到矩形内侧上方，横向照常挂外侧', () => {
        const session = newSessionWithSurface()
        bandTo(session, 'TextLayer', 180, 380) // rect (100,100) 80×280；视口下缘 400
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        // 外侧 386+17 = 403 > 400 → 翻内侧：底缘 = 380−6 → boxY = 357（357+17 = 374
        // ≤ 400 放得下）；横向 186+56 = 242 ≤ 600 放得下不翻
        expect(ctx.calls).toEqual([
            'fill:100,100,80,280',
            'stroke:100,100,80,280',
            'beginPath',
            'round:186,357,56,17,3',
            'fillPath',
            'text:80 × 280@192,365.5',
        ])
    })

    it('气泡盒右/下双越出（画到角落）：双轴各翻内侧', () => {
        const session = newSessionWithSurface()
        bandTo(session, 'TextLayer', 580, 380) // rect (100,100) 480×280
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        expect(ctx.calls).toEqual([
            'fill:100,100,480,280',
            'stroke:100,100,480,280',
            'beginPath',
            'round:518,357,56,17,3',
            'fillPath',
            'text:480 × 280@524,365.5',
        ])
    })

    it('矩形贴缘但气泡挂外侧仍放得下：保持挂外侧（翻转以气泡盒越出为触发，非贴缘不扰动）', () => {
        const session = newSessionWithSurface()
        bandTo(session, 'TextLayer', 490, 140) // rect 390×40：外侧 496+56 = 552 ≤ 600
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        expect(ctx.calls).toContain('round:496,146,56,17,3')
        expect(ctx.calls).toContain('text:390 × 40@502,154.5')
    })

    it('矩形右缘越出且翻内侧仍放不下（拖拽越过视口外）：钳入视口右缘', () => {
        const session = newSessionWithSurface()
        bandTo(session, 'TextLayer', 650, 140) // rect 550×40；翻内侧 588+56 = 644 > 600
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        // 三段钳制：max(0, min(外侧 656, 视口右缘 − 盒宽 544)) = 544——气泡右缘贴
        // 视口右缘 600，读数完整可见
        expect(ctx.calls).toContain('round:544,146,56,17,3')
        expect(ctx.calls).toContain('text:550 × 40@550,154.5')
    })

    it('zoom 折算：视口界按 surface/zoom 折算场景单位，屏幕观感恒定', () => {
        const session = newSessionWithSurface()
        session.setSurfaceSize(800, 400)
        bandTo(session, 'TextLayer', 390, 140) // rect 290×40；zoom 2 视口右缘 = 400 场景
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 2))

        // 外侧 393+28 = 421 > 400 → 翻内侧：boxX = 390−3−28 = 359（359+28 = 387 ≤ 400）；
        // 盒 28×8.5、间隙 3（/zoom 2 折算，与既有 zoom 折算用例同口径）
        expect(ctx.calls).toContain('round:359,143,28,8.5,1.5')
        expect(ctx.calls).toContain('text:290 × 40@362,147.25')
    })

    it('视口尺寸未量到（0×0）：翻转不误触发，气泡照常挂外侧（量不到按原锚放）', () => {
        const session = newSession() // surface 缺省 0×0（呈现环境未同步）
        bandTo(session, 'TextLayer', 580, 140)
        const ctx = mockCtx()
        drawCreateRubberBand(ctx, session, argsAt(session, 1))

        expect(ctx.calls).toContain('round:586,146,56,17,3')
        expect(ctx.calls).toContain('text:480 × 40@592,154.5')
    })
})

describe('roundRect 特性检测与 arc 降级（spec 20261130-42ff FR-4：旧引擎可观察降级不无声破损）', () => {
    it('roundRect 在场的 ctx：气泡走原生 roundRect 路径、零降级留痕', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140) // rect (100,100) 80×40
        const ctx = mockCtx()
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        try {
            drawCreateRubberBand(ctx, session, argsAt(session, 1))

            expect(ctx.calls).toContain('round:186,146,56,17,3') // 原生路径
            expect(ctx.calls).not.toContain('arc') // 未降级
            expect(warnSpy).not.toHaveBeenCalled()
        } finally {
            warnSpy.mockRestore()
        }
    })

    it('roundRect 缺失（旧引擎 ctx）：arc 四弧拼合绘制等效闭合圆角矩形', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140) // 气泡盒 (186,146) 56×17，圆角 3
        const ctx = mockCtxWithoutRoundRect()
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        try {
            drawCreateRubberBand(ctx, session, argsAt(session, 1))
        } finally {
            vi.restoreAllMocks()
        }

        // 等效闭合形状：move 左上角圆弧起点 → 四角弧（圆心/半径/角度按圆角矩形
        // 几何定义手算；弧间由 arc 隐式直线连出四条直边）→ closePath 收口。
        // 全程零 round 调用；文字/填充笔画不受降级影响。
        expect(ctx.calls).toEqual([
            'fill:100,100,80,40',
            'stroke:100,100,80,40',
            'beginPath',
            'move',
            'arc',
            'arc',
            'arc',
            'arc',
            'closePath',
            'fillPath',
            'text:80 × 40@192,154.5',
        ])
        expect(ctx.moves).toEqual([[189, 146]]) // (x + r, y)
        expect(ctx.arcs).toEqual([
            [239, 149, 3, -Math.PI / 2, 0], // 右上角：圆心 (x+w-r, y+r)，-90°→0°
            [239, 160, 3, 0, Math.PI / 2], // 右下角：圆心 (x+w-r, y+h-r)，0°→90°
            [189, 160, 3, Math.PI / 2, Math.PI], // 左下角：圆心 (x+r, y+h-r)，90°→180°
            [189, 149, 3, Math.PI, Math.PI * 1.5], // 左上角：圆心 (x+r, y+r)，180°→270°
        ])
    })

    it('roundRect 缺失：降级一次性留痕 console.warn 携带缺失能力名', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140)
        const ctx = mockCtxWithoutRoundRect()
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        try {
            drawCreateRubberBand(ctx, session, argsAt(session, 1))

            expect(warnSpy).toHaveBeenCalledTimes(1)
            expect(String(warnSpy.mock.calls[0]?.[0])).toMatch(/roundRect/)
        } finally {
            warnSpy.mockRestore()
        }
    })

    it('同实例重复绘制：降级留痕只一次（warn 计数恒 1，不刷屏）', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140)
        const ctx = mockCtxWithoutRoundRect()
        const args = argsAt(session, 1)
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        try {
            drawCreateRubberBand(ctx, session, args)
            drawCreateRubberBand(ctx, session, args)
            drawCreateRubberBand(ctx, session, args)

            expect(warnSpy).toHaveBeenCalledTimes(1)
        } finally {
            warnSpy.mockRestore()
        }
    })

    it('不同 ctx 实例各自留痕一次：实例级标记而非模块级', () => {
        const session = newSession()
        bandTo(session, 'TextLayer', 180, 140)
        const args = argsAt(session, 1)
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        try {
            const ctxA = mockCtxWithoutRoundRect()
            drawCreateRubberBand(ctxA, session, args)
            const ctxB = mockCtxWithoutRoundRect()
            drawCreateRubberBand(ctxB, session, args)

            expect(warnSpy).toHaveBeenCalledTimes(2)
        } finally {
            warnSpy.mockRestore()
        }
    })
})
