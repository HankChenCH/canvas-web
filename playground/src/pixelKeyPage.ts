import { canvasFontCssFamily, loadCanvasFont } from '@hankchen/canvas-browser-renderer'

/**
 * 像素抽样重点页：字体物化（spec 20261130-42ff 实现决策 5，工单 20261130-8016）。
 *
 * webfont 经渲染端生产的物化函数（loadCanvasFont = Materializer 默认 loadFont 注入
 * 值，同一条 FontFace 注册路径）加载完成后才绘制；等待带超时兜底——WebKit 的
 * document.fonts.ready 有过早 resolve 与永不 resolve 双向 bug 记录（调研报告
 * need20261130-3eda-cf5d 来源 26/27），早 resolve 由显式 FontFace.load 兜住（本页
 * 等 loadCanvasFont 完成，不单赌 fonts.ready），永不 resolve 由竞速 timeout 解锁，
 * 降级可观察（data-pixel-font 状态 + console 留痕），不无声吞掉。
 *
 * 绘制内容确定性（§R2 flaky 清单）：只画 fill（fillRect/fillText）——Gecko 有
 * stroke 抗锯齿逐次运行抖动实录（WPT#63057），stroke 不进画面；文字全部落在
 * webfont 覆盖面内（Latin），CJK 会落系统 fallback 字体（runner 与平台字体集
 * 不可控）不进画面；坐标全整数，textBaseline/textAlign 显式落定。
 *
 * 状态信号（e2e 断言面，页面可观察）：data-pixel-ready="drawn" = 绘制终局（任何
 * 路径都落此信号，让断言快速见到终局而非等超时）；data-pixel-font = materialized
 * （webfont 物化成功）| timeout-fallback（等待超时兜底降级）| load-failed
 * （物化被拒降级，warn 带原因）。e2e 只认 materialized，其余状态断言红。
 */

const FONT_REF = '/fonts/open-sans.ttf'
const FONT_WAIT_TIMEOUT_MS = 8000

/** promise 与定时超时竞速：超时方 resolve null（不抛错），先到者定局；败方
 * promise 的后续 settle 由 Promise.race 挂接的处理者收走，无 unhandled rejection */
function racedWithTimeout<T>(label: string, promise: Promise<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | null = null
    const deadline = new Promise<null>((resolve) => {
        timer = setTimeout(() => {
            console.warn(`[pixel] 字体等待超时兜底：${label} ${ms}ms 未落定，按超时降级继续`)
            resolve(null)
        }, ms)
    })
    return Promise.race([promise, deadline]).finally(() => {
        if (timer !== null) clearTimeout(timer)
    })
}

/** 绘制终局状态：e2e 经 data-pixel-font 断言，materialized 之外全红 */
type FontMaterialization = 'materialized' | 'timeout-fallback' | 'load-failed'

function drawKeyPage(ctx: CanvasRenderingContext2D, fontFamily: string): void {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    // 非文本确定性锚：一块纯色实心矩形（fill，无 AA 依赖字体栈）
    ctx.fillStyle = '#2f6fd0'
    ctx.fillRect(24, 24, 120, 40)
    // 字体族映射与编辑器/渲染端同源（canvasFontCssFamily：注册族名 + sans-serif 兜底）
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#111111'
    const lines: Array<[string, number, number, number]> = [
        // [内容, 字号, x, 基线 y]——基线间距全整数，内容全在 Open Sans 覆盖面内
        ['Webfont 0123456789', 40, 24, 140],
        ['The quick brown fox jumps over', 24, 24, 190],
        ['the lazy dog', 24, 24, 224],
        ['pixel sampling · aegq MPQ', 16, 24, 268],
    ]
    for (const [text, size, x, y] of lines) {
        ctx.font = `${size}px ${fontFamily}`
        ctx.fillText(text, x, y)
    }
}

async function main(): Promise<void> {
    const root = document.querySelector<HTMLElement>('[data-pixel-page]')
    const canvas = document.querySelector<HTMLCanvasElement>('[data-pixel-canvas]')
    const ctx = canvas?.getContext('2d')
    if (!root || !canvas || !ctx) {
        // 重点页自身的 DOM 契约破了——如实抛错，不落 drawn 信号（e2e 等待超时红）
        throw new Error('[pixel] 重点页 DOM 契约破损：data-pixel-page / data-pixel-canvas 缺失或拿不到 2d 上下文')
    }

    let state: FontMaterialization
    let family = 'sans-serif'
    try {
        // 两等待并行竞速同一兜底时限：显式 load 是物化权威（fonts.ready 过早 resolve
        // 也不受影响），fonts.ready 超时只在 console 留痕——字体已物化则绘制不受它牵连
        const [loadedFamily] = await Promise.all([
            racedWithTimeout(`FontFace 物化 ${FONT_REF}`, loadCanvasFont(FONT_REF), FONT_WAIT_TIMEOUT_MS),
            racedWithTimeout('document.fonts.ready', document.fonts.ready, FONT_WAIT_TIMEOUT_MS),
        ])
        if (loadedFamily !== null) {
            state = 'materialized'
            family = canvasFontCssFamily(FONT_REF)
        } else {
            state = 'timeout-fallback'
        }
    } catch (error) {
        // 物化被拒（404/解析失败等）：渲染端契约是 reject 给调用方决定降级——本页
        // 降级为系统无衬线并留痕，断言经 data-pixel-font 读到红
        state = 'load-failed'
        console.warn(`[pixel] webfont 物化失败：${error instanceof Error ? error.message : String(error)}——降级系统无衬线绘制`)
    }

    drawKeyPage(ctx, state === 'materialized' ? family : 'sans-serif')
    root.setAttribute('data-pixel-ready', 'drawn')
    root.setAttribute('data-pixel-font', state)
}

void main()
