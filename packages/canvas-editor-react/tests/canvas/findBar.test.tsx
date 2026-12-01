// @vitest-environment jsdom
/**
 * FindBar（react 移植，工票 20261201-fee5）——vue 包 findBar.mount.test.ts 的
 * 同域移植：
 * - 开合：默认不渲染；⌘F 分派端到端（executeShortcut('findReplace') → 内核
 *   beginFind → 会话态 → 面板）即开且聚焦查询框；Esc 关闭（closeFind）即摘；
 *   关开往返查询词保留（内核会话态语义的面板呈现）；
 * - 输入即扫：查询词/替换词直写内核（无本地副本），计数「第 x/N 处」随派生
 *   matches 与游标联动；未命中「无结果」；可用态按命中数与游标裁剪；
 * - 四按钮分发：上一处/下一处 = setFindCursor + setSelection + panToBox（导航
 *   序 = 视觉序）；替换 = replaceOne 后跟随新当前命中；全部替换 = replaceAll +
 *   「已替换 N 处」瞬时反馈；
 * - Enter=下一处 / Shift+Enter=上一处（两输入一致）；
 * - 重复 ⌘F 重新聚焦查询框——仅当焦点不在输入框（editableTarget 让路口径）；
 * - 文本编辑态 ⌘F 让路（桥分类器既有规则端到端）；
 * - 浮层不透传：pointerdown 冒泡被拦（点查找条不触发画布点选/平移）。
 */
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement, createRef } from 'react'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import { FindBar, type FindBarHandle } from '../../src/canvas/FindBar'
import { useShortcuts } from '../../src/shared/useShortcuts'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

/** 双层夹具：视觉序 = 数组尾→头，查询「春季」命中 [layer1, layer0] */
function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({
        width: 800,
        height: 600,
        background: null,
        layers: [
            textLayer({ text: '2026 春季', position: { x: 100 } }),
            textLayer({ text: '春季班', position: { x: 300 } }),
        ],
    })
    return editor
}

function mountBar(editor: EditorSession) {
    const handle = createRef<FindBarHandle>()
    const container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
        render(createElement(FindBar, { editor, ref: handle }), { container })
    })
    const query = () => container.querySelector<HTMLInputElement>('[data-find-query]')
    const setValue = (selector: string, value: string): void => {
        const input = container.querySelector<HTMLInputElement>(selector)!
        act(() => {
            fireEvent.change(input, { target: { value } })
        })
    }
    const click = (selector: string): void => {
        act(() => {
            fireEvent.click(container.querySelector<HTMLElement>(selector)!)
        })
    }
    const key = (selector: string, init: KeyboardEventInit): void => {
        const el = container.querySelector<HTMLElement>(selector)!
        act(() => {
            el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
        })
    }
    return { container, handle, query, setValue, click, key }
}

/** 窗口键直发：返回是否被 preventDefault（让路=false 不拦默认；分派=true 拦下） */
const press = (init: KeyboardEventInit, target: EventTarget = window): boolean => {
    let cancelled = false
    act(() => {
        cancelled = !target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
    })
    return cancelled
}

afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
})

describe('FindBar：开合', () => {
    it('默认不渲染；⌘F 分派端到端（executeShortcut → beginFind）即开且聚焦查询框', () => {
        const editor = makeEditor()
        const mounted = mountBar(editor)
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()

        act(() => {
            expect(editor.executeShortcut('findReplace')).toBe(true)
        })
        expect(mounted.container.querySelector('[data-find-bar]')).not.toBeNull()
        expect(document.activeElement).toBe(mounted.query())
    })

    it('Esc（输入框内）关闭：closeFind 调用、面板即摘', () => {
        const editor = makeEditor()
        editor.beginFind()
        const spy = vi.spyOn(editor, 'closeFind')
        const mounted = mountBar(editor)

        mounted.key('[data-find-query]', { key: 'Escape' })
        expect(spy).toHaveBeenCalledTimes(1)
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()
    })

    it('关开往返：查询词保留（closeFind → beginFind 同文档连续改字）', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        mounted.setValue('[data-find-query]', '春季')
        mounted.key('[data-find-query]', { key: 'Escape' })
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()

        act(() => {
            editor.beginFind()
        })
        expect(mounted.query()).not.toBeNull()
        expect(mounted.query()!.value).toBe('春季')
    })

    it('✕ 关闭钮：closeFind 调用、面板即摘，「已替换 N 处」瞬时反馈随关清、重开不回显', () => {
        const editor = makeEditor()
        editor.beginFind()
        const spy = vi.spyOn(editor, 'closeFind')
        const mounted = mountBar(editor)

        // 造出替换反馈，验证它随 ✕ 关闭清空
        mounted.setValue('[data-find-query]', '春季')
        mounted.setValue('[data-find-replace]', '秋季')
        mounted.click('[data-find-replace-all]')
        expect(mounted.container.querySelector('[data-find-note]')).not.toBeNull()

        mounted.click('[data-find-close]')
        expect(spy).toHaveBeenCalledTimes(1)
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()

        act(() => {
            editor.beginFind()
        })
        expect(mounted.container.querySelector('[data-find-bar]')).not.toBeNull()
        expect(mounted.container.querySelector('[data-find-note]')).toBeNull()
    })

    it('handle.close（表面组件 Escape 转发路径）与 Esc 同走 closeFind', () => {
        const editor = makeEditor()
        editor.beginFind()
        const spy = vi.spyOn(editor, 'closeFind')
        const mounted = mountBar(editor)

        act(() => {
            mounted.handle.current!.close()
        })
        expect(spy).toHaveBeenCalledTimes(1)
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()
    })
})

describe('FindBar：输入即扫与计数', () => {
    it('查询词直写内核（无本地副本），计数「第 x/N 处」随派生 matches 联动（视觉序）', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)

        mounted.setValue('[data-find-query]', '春季')
        expect(editor.store.ui.find.query).toBe('春季')
        // 视觉序首命中 = 数组尾层（春季班）
        expect(mounted.container.querySelector('[data-find-count]')!.textContent).toBe('第 1/2 处')
    })

    it('未命中「无结果」；空 query 计数留空', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)

        mounted.setValue('[data-find-query]', '不存在')
        expect(mounted.container.querySelector('[data-find-count]')!.textContent).toBe('无结果')
        mounted.setValue('[data-find-query]', '')
        expect(mounted.container.querySelector('[data-find-count]')!.textContent).toBe('')
    })

    it('替换词直写内核', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        mounted.setValue('[data-find-replace]', '秋季')
        expect(editor.store.ui.find.replacement).toBe('秋季')
    })
})

describe('FindBar：四按钮分发与可用态', () => {
    it('无命中：四按钮全部禁用', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        for (const hook of ['prev', 'next', 'replace-one', 'replace-all']) {
            expect(mounted.container.querySelector(`[data-find-${hook}]`)!.hasAttribute('disabled')).toBe(true)
        }
    })

    it('下一处：游标 +1、选中命中层、panToBox 视口跟随；末处禁用下一处、首处禁用上一处', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        const panSpy = vi.spyOn(editor, 'panToBox')
        const mounted = mountBar(editor)

        expect(mounted.container.querySelector('[data-find-prev]')!.hasAttribute('disabled')).toBe(true)
        mounted.click('[data-find-next]')
        expect(editor.findCursor).toBe(1)
        expect(editor.store.ui.selection).toEqual(['layers', 0])
        expect(panSpy).toHaveBeenCalledWith(editor.layerBoxAt(['layers', 0]))
        expect(mounted.container.querySelector('[data-find-next]')!.hasAttribute('disabled')).toBe(true)

        mounted.click('[data-find-prev]')
        expect(editor.findCursor).toBe(0)
        expect(editor.store.ui.selection).toEqual(['layers', 1])
    })

    it('Enter=下一处 / Shift+Enter=上一处（查询输入）', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        const mounted = mountBar(editor)

        mounted.key('[data-find-query]', { key: 'Enter' })
        expect(editor.findCursor).toBe(1)
        mounted.key('[data-find-query]', { key: 'Enter', shiftKey: true })
        expect(editor.findCursor).toBe(0)
    })

    it('替换：replaceOne 分发，成功后跟随新当前命中（内核游标原地指向下一处）', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        const replaceSpy = vi.spyOn(editor, 'replaceOne')
        const mounted = mountBar(editor)

        mounted.click('[data-find-replace-one]')
        expect(replaceSpy).toHaveBeenCalledTimes(1)
        // 视觉序首命中（春季班）被替换 → 派生列表缩一位，原下标即下一处
        // （2026 春季 上的命中），选中跟随
        expect(editor.store.ui.selection).toEqual(['layers', 0])
    })

    it('替换真实接线：写值经内核落盘、命中列表随 doc 变更收缩、计数联动', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        editor.setFindReplacement('秋季')
        const mounted = mountBar(editor)

        mounted.click('[data-find-replace-one]')
        // 视觉序首命中 = 数组尾层（春季班）；前层暂未被替换
        expect((editor.store.doc!.layers[1] as { text: string }).text).toBe('秋季班')
        expect((editor.store.doc!.layers[0] as { text: string }).text).toBe('2026 春季')
        expect(mounted.container.querySelector('[data-find-count]')!.textContent).toBe('第 1/1 处')
    })

    it('全部替换：replaceAll 一步落盘 + 「已替换 N 处」反馈；命中清空后四按钮禁用', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        editor.setFindReplacement('秋季')
        const mounted = mountBar(editor)

        mounted.click('[data-find-replace-all]')
        expect(editor.store.doc!.layers.map((l) => (l as { text: string }).text)).toEqual(['2026 秋季', '秋季班'])
        expect(mounted.container.querySelector('[data-find-note]')!.textContent).toBe('已替换 2 处')
        expect(mounted.container.querySelector('[data-find-count]')!.textContent).toBe('无结果')
        for (const hook of ['prev', 'next', 'replace-one', 'replace-all']) {
            expect(mounted.container.querySelector(`[data-find-${hook}]`)!.hasAttribute('disabled')).toBe(true)
        }
    })

    it('查询词变更清「已替换 N 处」瞬时反馈', () => {
        const editor = makeEditor()
        editor.beginFind()
        editor.setFindQuery('春季')
        editor.setFindReplacement('秋季')
        const mounted = mountBar(editor)
        mounted.click('[data-find-replace-all]')
        expect(mounted.container.querySelector('[data-find-note]')).not.toBeNull()

        mounted.setValue('[data-find-query]', '秋季')
        expect(mounted.container.querySelector('[data-find-note]')).toBeNull()
    })
})

describe('FindBar：重复 ⌘F 重新聚焦', () => {
    it('焦点不在输入框时：⌘F 重新聚焦查询框', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        ;(document.activeElement as HTMLElement).blur()

        press({ key: 'f', metaKey: true })
        expect(document.activeElement).toBe(mounted.query())
    })

    it('大写锁定（key=F）同款聚焦：键名小写归一（与内核分类器同口径）', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        ;(document.activeElement as HTMLElement).blur()

        press({ key: 'F', metaKey: true })
        expect(document.activeElement).toBe(mounted.query())
    })

    it('焦点在替换输入框时：⌘F 让路不抢焦点（editableTarget 既有规则）', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)
        const replaceInput = mounted.container.querySelector<HTMLInputElement>('[data-find-replace]')!
        act(() => {
            replaceInput.focus()
        })
        expect(document.activeElement).toBe(replaceInput)

        // 事件 target = 聚焦的输入框（真机 keydown 即派发在焦点元素上）
        press({ key: 'f', metaKey: true }, replaceInput)
        expect(document.activeElement).toBe(replaceInput)
    })
})

describe('FindBar：编辑态让路与浮层隔离', () => {
    it('文本编辑态 ⌘F 让路（桥分类器既有规则端到端）：面板不开；提交后 ⌘F 可开', () => {
        const editor = makeEditor()
        renderHook(() => useShortcuts(editor))
        const mounted = mountBar(editor)

        act(() => {
            expect(editor.beginTextEdit(['layers', 0])).toBe(true)
        })
        expect(press({ key: 'f', metaKey: true })).toBe(false) // 让路：不拦默认、不分派
        expect(mounted.container.querySelector('[data-find-bar]')).toBeNull()

        act(() => {
            editor.commitTextEdit('改完')
        })
        expect(press({ key: 'f', metaKey: true })).toBe(true) // 非编辑态照常分派
        expect(mounted.container.querySelector('[data-find-bar]')).not.toBeNull()
    })

    it('浮层不透传：查找条根 pointerdown 不冒泡（画布点选/平移不触发）', () => {
        const editor = makeEditor()
        editor.beginFind()
        const mounted = mountBar(editor)

        const bubbled = vi.fn()
        document.body.addEventListener('pointerdown', bubbled)
        const bar = mounted.container.querySelector<HTMLElement>('[data-find-bar]')!
        act(() => {
            bar.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        })
        expect(bubbled).not.toHaveBeenCalled()
        document.body.removeEventListener('pointerdown', bubbled)
    })
})
