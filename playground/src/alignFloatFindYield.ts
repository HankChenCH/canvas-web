/**
 * 查找期对齐浮条让位（spec 20261231-b004 FR-3，场景 S3）：宿主定位壳按内核
 * 查找会话态位移——会话打开时壳从画布顶部原位下移到查找条下方（查找条下缘 +
 * 让位间距），关闭回原位。查找条与对齐浮条组件零改动（定位归宿主是既有工单
 * 决策）；vue 目验页与 react 目验页共用本装配，各自只出容器/壳两个取元素口。
 */
import type { EditorSession } from '@hankchen/canvas-editor'

/** 查找条挂载钩子（包组件自带目验钩子，这里只读它的几何，不碰组件内部） */
const FIND_BAR_HOOK = '[data-find-bar]'

/** 让位间距：查找条下缘与浮条壳的空隙（px） */
const YIELD_GAP_PX = 8

/** 会话已开但查找条尚未渲染时的重试帧数上限（正常渲染落定一帧即成，20 帧 =
 *  慢机渲染排队余量；给足即弃——弃则壳维持原位，回落到改动前的既有形态而非
 *  卡死在错位） */
const MAX_RENDER_WAIT_FRAMES = 20

export function bindAlignFloatFindYield(options: {
    editor: EditorSession
    /** 壳与查找条共同的定位上下文容器（.canvas-area） */
    container: () => HTMLElement | null
    /** 对齐浮条定位壳元素（内联 top 样式的落点） */
    shell: () => HTMLElement | null
}): () => void {
    const { editor, container, shell } = options
    let frame = 0
    let waits = 0

    const clearTop = (): void => {
        const shellEl = shell()
        if (shellEl !== null) shellEl.style.top = ''
    }

    const placeBelowFindBar = (): void => {
        const host = container()
        const shellEl = shell()
        if (host === null || shellEl === null) return
        const bar = host.querySelector<HTMLElement>(FIND_BAR_HOOK)
        if (bar === null) {
            if (waits < MAX_RENDER_WAIT_FRAMES) {
                waits += 1
                frame = requestAnimationFrame(placeBelowFindBar)
            } else {
                // 降级已有归宿（壳维持原位）但须可观察：warn 一次，使其与
                // 「装配没接」在排查时可分辨
                console.warn('alignFloatFindYield: find bar not rendered in time, yield aborted')
            }
            return
        }
        // 壳与查找条同容器的相对几何：条下缘 − 容器上缘 + 间距（对中间定位层
        // 稳健，不依赖 offsetParent 链）
        const barRect = bar.getBoundingClientRect()
        const hostRect = host.getBoundingClientRect()
        shellEl.style.top = `${barRect.bottom - hostRect.top + YIELD_GAP_PX}px`
    }

    const sync = (): void => {
        cancelAnimationFrame(frame)
        waits = 0
        if (!editor.store.ui.find.open) {
            clearTop()
            return
        }
        frame = requestAnimationFrame(placeBelowFindBar)
    }

    const unsubscribe = editor.subscribe((change) => {
        if (change.scope !== 'ui' || change.branch !== 'find') return
        sync()
    })
    sync()

    return () => {
        cancelAnimationFrame(frame)
        unsubscribe()
        clearTop()
    }
}
