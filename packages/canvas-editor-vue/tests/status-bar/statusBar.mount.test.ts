// @vitest-environment jsdom
/**
 * StatusBar 组件集成测试（工单 14 + playground-canvas-first 工单 01）：读数随 store/prop 实时更新。
 * - 缩放百分比：ui.viewport 分支通知驱动（含四舍五入取整）；
 * - 选中图层路径：ui.selection 分支驱动 + formatLayerPath 展示；无选择回落文案；
 * - 物化进行数：宿主注入 prop，>0 显示该段、归零隐藏（响应式）；
 * - 坐标尺寸段：组件内部由文档 position + layerBoxAt 解析盒计算，随选择出现、
 *   未选中隐藏，拖动文档事务实时联动；
 * - 资源/保存/反馈段：宿主注入 prop（资源就绪/保存态/动作结果），缺省隐藏；
 * - schema 声明态段：组件直读 ui 分支（已注入顶层 N 键 / 无候选）。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

import { EditorSession, type FrameScheduler } from '@hankchen/canvas-editor'

import StatusBar from '../../src/status-bar/StatusBar.vue'
import { useShortcutsHelp } from '../../src/shared/useShortcutsHelp'
import { useTransientFeedback } from '../../src/shared/useTransientFeedback'
import { textLayer } from '../../../canvas-editor/tests/support/fixtures'

const nullScheduler: FrameScheduler = () => () => {}

function makeEditor(): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
    return editor
}

type BarProps = {
    pendingCount?: number
    resourceNote?: string
    saveState?: 'dirty' | 'clean'
    feedback?: string
}

const mountBar = (editor: EditorSession, barProps: BarProps = {}) =>
    mount(StatusBar, { props: { editor, ...barProps }, attachTo: document.body })

describe('StatusBar：缩放百分比', () => {
    it('随视口分支实时更新（zoom 1.5 → 150%）', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-zoom]').text()).toBe('100%')

        editor.store.setViewport({ x: 0, y: 0, zoom: 1.5 })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-zoom]').text()).toBe('150%')
        wrapper.unmount()
    })

    it('取整：zoom 0.755 → 76%', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        editor.store.setViewport({ x: 0, y: 0, zoom: 0.755 })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-zoom]').text()).toBe('76%')
        wrapper.unmount()
    })
})

describe('StatusBar：选中图层路径', () => {
    it('随选择分支实时更新：根层/格内容路径格式化', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-selection]').text()).toBe('未选中图层')

        editor.setSelection(['layers', 0])
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-selection]').text()).toBe('图层 0')

        editor.setSelection(['layers', 0, 'rows', 2, 'cells', 1, 'content'])
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-selection]').text()).toBe('图层 0 · 行 2 · 格 1 · 格内容')
        wrapper.unmount()
    })

    it('打开文档复位选择后回落「未选中图层」', async () => {
        const editor = makeEditor()
        editor.setSelection(['layers', 0])
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-selection]').text()).toBe('图层 0')

        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-selection]').text()).toBe('未选中图层')
        wrapper.unmount()
    })
})

describe('StatusBar：物化进行数（宿主注入）', () => {
    it('>0 显示该段，归零后隐藏', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor, { pendingCount: 3 })
        expect(wrapper.find('[data-pending]').text()).toBe('物化中 3')

        await wrapper.setProps({ pendingCount: 0 })
        expect(wrapper.find('[data-pending]').exists()).toBe(false)
        wrapper.unmount()
    })

    it('缺省 0：无物化段', () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-pending]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('StatusBar：坐标尺寸段（组件内部计算）', () => {
    it('未选中隐藏，选中后出现：x/y/锚点读文档 position，宽高读解析盒', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-geometry]').exists()).toBe(false)

        editor.setSelection(['layers', 0])
        await wrapper.vm.$nextTick()
        // 缺省夹具：position {x:0, y:0, anchor:'top-left'}，shape 100×50
        expect(wrapper.find('[data-geometry]').text()).toBe('x=0 y=0 · 100×50 · 左上锚')
        wrapper.unmount()
    })

    it('锚点与小数取整：bottom-right + 浮点 position 按整数展示', async () => {
        const editor = new EditorSession({ scheduleFrame: nullScheduler })
        editor.openDocument({
            width: 800,
            height: 600,
            background: null,
            layers: [textLayer({ position: { anchor: 'bottom-right', x: 120.4, y: 80.6 } })],
        })
        const wrapper = mountBar(editor)
        editor.setSelection(['layers', 0])
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-geometry]').text()).toBe('x=120 y=81 · 100×50 · 右下锚')
        wrapper.unmount()
    })

    it('拖动文档事务实时联动（无需选择变更）', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        editor.setSelection(['layers', 0])
        await wrapper.vm.$nextTick()

        editor.beginDrag(['layers', 0], 0, 0)
        editor.dragTo(30.6, 40.4)
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-geometry]').text()).toBe('x=31 y=40 · 100×50 · 左上锚')

        editor.endDrag()
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-geometry]').text()).toBe('x=31 y=40 · 100×50 · 左上锚')
        wrapper.unmount()
    })

    it('打开文档复位选择后隐藏', async () => {
        const editor = makeEditor()
        editor.setSelection(['layers', 0])
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-geometry]').exists()).toBe(true)

        editor.openDocument({ width: 800, height: 600, background: null, layers: [textLayer({ priority: 10 })] })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-geometry]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('StatusBar：资源状态段（宿主注入）', () => {
    it('缺省隐藏，随 resourceNote 出现/更新/消失', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-resource]').exists()).toBe(false)

        await wrapper.setProps({ resourceNote: '资源物化中（在途 2）…' })
        expect(wrapper.find('[data-resource]').text()).toBe('资源物化中（在途 2）…')

        await wrapper.setProps({ resourceNote: '资源就绪，已渲染' })
        expect(wrapper.find('[data-resource]').text()).toBe('资源就绪，已渲染')

        await wrapper.setProps({ resourceNote: '' })
        expect(wrapper.find('[data-resource]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('StatusBar：保存态段（宿主注入）', () => {
    it('缺省隐藏，dirty 显示 ● 未保存', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-save]').exists()).toBe(false)

        await wrapper.setProps({ saveState: 'dirty' })
        expect(wrapper.find('[data-save]').text()).toBe('● 未保存')
        wrapper.unmount()
    })

    it('clean 显示 ○ 已保存', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor, { saveState: 'dirty' })
        await wrapper.setProps({ saveState: 'clean' })
        expect(wrapper.find('[data-save]').text()).toBe('○ 已保存')
        wrapper.unmount()
    })
})

describe('StatusBar：schema 声明态段（组件直读 ui 分支）', () => {
    it('未注入显示未注入，注入后显示顶层键数，清除后回落', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-schema]').text()).toBe('schema 未注入')

        editor.setDataSourceSchema({
            type: 'object',
            properties: {
                orderNo: { type: 'string', description: '订单编号' },
                assets: { type: 'object', properties: { banner: { type: 'string' } } },
                order: { type: 'object', properties: { items: { type: 'array' } } },
            },
        })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-schema]').text()).toBe('schema 已注入顶层 3 键')

        editor.setDataSourceSchema(null)
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-schema]').text()).toBe('schema 未注入')
        wrapper.unmount()
    })

    it('声明被拒显示拒绝明细（与未注入分明），再注入合法声明恢复键数读数', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)

        // 开放映射（ADR 0020 前合法契约）注入被拒：读数带教学明细，不再是笼统「无候选」
        editor.setDataSourceSchema({
            type: 'object',
            properties: { name: { type: 'string' } },
            additionalProperties: true,
        })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-schema]').text()).toContain('schema 声明被拒')
        expect(wrapper.find('[data-schema]').text()).toContain('additionalProperties')

        editor.setDataSourceSchema({
            type: 'object',
            properties: { orderNo: { type: 'string' } },
        })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-schema]').text()).toBe('schema 已注入顶层 1 键')
        wrapper.unmount()
    })
})

describe('StatusBar：缩放控件（kbd-nav 工单 04 弹层菜单；editor-top-toolbar 工单 05 迁 DropdownMenu 底座）', () => {
    beforeEach(() => {
        useShortcutsHelp().close()
    })

    /** 开菜单的挂载：surface 已设尺寸（放大/缩小的视口中心锚需要）；await 渲染完成 */
    const mountWithMenu = async (editor: EditorSession) => {
        editor.setSurfaceSize(800, 600)
        const wrapper = mountBar(editor)
        await wrapper.find('[data-zoom]').trigger('click')
        return wrapper
    }

    it('% 段可点击：弹层菜单五项齐现（role=menu 归底座；data-zoom-* 钩子沿浮条命名经 item dataAttrs 透传）', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(false)

        await wrapper.find('[data-zoom]').trigger('click')
        const menu = wrapper.find('[data-dropdown-menu]')
        expect(menu.exists()).toBe(true)
        expect(menu.attributes('role')).toBe('menu')
        expect(wrapper.find('[data-zoom]').attributes('aria-expanded')).toBe('true')
        for (const hook of ['data-zoom-100', 'data-zoom-fit', 'data-zoom-fit-selection', 'data-zoom-in', 'data-zoom-out']) {
            expect(wrapper.find(`[${hook}]`).exists()).toBe(true)
        }
        wrapper.unmount()
    })

    it('分发：放大 = 视口中心 ×1.25，缩小 = ÷1.25，读数联动', async () => {
        const editor = makeEditor()
        const wrapper = await mountWithMenu(editor)

        await wrapper.find('[data-zoom-in]').trigger('click')
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1.25, 9)
        expect(wrapper.find('[data-zoom]').text()).toBe('125%') // 读数联动

        // 菜单已随分发收起，重开再缩小
        await wrapper.find('[data-zoom]').trigger('click')
        await wrapper.find('[data-zoom-out]').trigger('click')
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1, 9)
        expect(wrapper.find('[data-zoom]').text()).toBe('100%')
        wrapper.unmount()
    })

    it('分发：100% 复位（视口中心为锚、平移不跳变）', async () => {
        const editor = makeEditor()
        editor.store.setViewport({ x: 0, y: 0, zoom: 2 })
        const wrapper = await mountWithMenu(editor)
        // 平移不跳变 = 复位前后屏幕中心下的场景点不动（resetZoom 中心锚语义）
        const centerSceneBefore = editor.toScenePoint(400, 300)

        await wrapper.find('[data-zoom-100]').trigger('click')
        expect(editor.store.ui.viewport.zoom).toBe(1)
        expect(editor.toScenePoint(400, 300)).toEqual(centerSceneBefore)
        expect(wrapper.find('[data-zoom]').text()).toBe('100%')
        wrapper.unmount()
    })

    it('分发：适应画布整页可见；适应选区按选中盒放大', async () => {
        const editor = makeEditor()
        editor.zoomAt(100, 100, 3)
        const wrapper = await mountWithMenu(editor)

        await wrapper.find('[data-zoom-fit]').trigger('click')
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(1, 9) // 800×600 画布配 800×600 表面
        expect(wrapper.find('[data-zoom]').text()).toBe('100%')

        editor.setSelection(['layers', 0]) // 缺省盒 100×50 → fit 后放大（上限 8）
        await wrapper.find('[data-zoom]').trigger('click')
        await wrapper.find('[data-zoom-fit-selection]').trigger('click')
        expect(editor.store.ui.viewport.zoom).toBeCloseTo(8, 9)
        expect(wrapper.find('[data-zoom]').text()).toBe('800%')
        wrapper.unmount()
    })

    it('收菜单：点项即收；点外收；Escape 收', async () => {
        const editor = makeEditor()
        const wrapper = await mountWithMenu(editor)
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(true)

        // 点外（window pointerdown）收
        document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(false)

        // 重开后 Escape 收
        await wrapper.find('[data-zoom]').trigger('click')
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(true)
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(false)

        // 重开后点项分发即收
        await wrapper.find('[data-zoom]').trigger('click')
        await wrapper.find('[data-zoom-in]').trigger('click')
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(false)
        wrapper.unmount()
    })

    it('未打开时不触发收菜单监听：Escape 落在注册表外原样放行', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-dropdown-menu]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('StatusBar：「快捷键」段按钮（kbd-nav 工单 04，帮助面板第二入口）', () => {
    beforeEach(() => {
        useShortcutsHelp().close()
    })

    it('点击开帮助面板单例态，再点收（与 ⌘/ 入口共享同一 open）', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        const help = useShortcutsHelp()
        expect(wrapper.find('[data-help]').text()).toBe('快捷键')

        await wrapper.find('[data-help]').trigger('click')
        expect(help.open.value).toBe(true)

        await wrapper.find('[data-help]').trigger('click')
        expect(help.open.value).toBe(false)
        wrapper.unmount()
    })

    // 平台文案（jsdom navigator.platform 为空 → win 文本系；mac 用 navigator 桩）
    const withNavigator = (nav: Record<string, unknown>, run: () => void): void => {
        const original = window.navigator
        Object.defineProperty(window, 'navigator', { value: nav, configurable: true })
        try {
            run()
        } finally {
            Object.defineProperty(window, 'navigator', { value: original, configurable: true })
        }
    }

    it('tooltip 键位提示按平台渲染：缺省 win 文本系（Ctrl+/）', () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-help]').attributes('title')).toBe('快捷键帮助（Ctrl+/）')
        wrapper.unmount()
    })

    it('tooltip 键位提示按平台渲染：mac 形态（⌘/）', () => {
        withNavigator({ platform: 'MacIntel' }, () => {
            const wrapper = mountBar(makeEditor())
            expect(wrapper.find('[data-help]').attributes('title')).toBe('快捷键帮助（⌘/）')
            wrapper.unmount()
        })
    })
})

describe('StatusBar：瞬时反馈段（宿主注入）', () => {
    it('缺省隐藏，随 feedback 出现/消失', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-feedback]').exists()).toBe(false)

        await wrapper.setProps({ feedback: '已保存 graph JSON（canvas.graph.json）' })
        expect(wrapper.find('[data-feedback]').text()).toBe('已保存 graph JSON（canvas.graph.json）')

        await wrapper.setProps({ feedback: '' })
        expect(wrapper.find('[data-feedback]').exists()).toBe(false)
        wrapper.unmount()
    })
})

describe('StatusBar：长文案段截断与读数段保号（overlay-viewport-fit FR-1，场景 S1）', () => {
    /** 长诊断（宿主注入量级）：状态栏任意窗口宽度无静默裁切——段内省略号截断
     *  由 CSS 呈现（jsdom 不算样式表，截断声明按样式文本结构断言，见下组），
     *  DOM 层可断言的是 title 挂段内完整文案（悬停看全文）与读数段保号在场 */
    const LONG_DIAGNOSTIC =
        '保存失败：schema 校验拒绝——additionalProperties 开放映射契约已废除，' +
        '动态键 banner.src / banner.alt / order.items[].qty 请由宿主组装成具体 properties 后重新注入'
    const LONG_RESOURCE_NOTE =
        '资源物化中（在途 4）：banner.png / logo.svg / qr-bg.webp / seal.png——' +
        '大图逐张解码入位，期间导出以占位底色呈现'

    it('长诊断反馈段：title 挂完整文案、文本不丢字；schema 被拒明细段同款截断', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor, { feedback: LONG_DIAGNOSTIC })
        // 开放映射注入被拒：明细段吃教学明细（长诊断在案场景）
        editor.setDataSourceSchema({
            type: 'object',
            properties: { name: { type: 'string' } },
            additionalProperties: true,
        })
        await wrapper.vm.$nextTick()

        const feedback = wrapper.find('[data-feedback]')
        expect(feedback.text()).toBe(LONG_DIAGNOSTIC)
        expect(feedback.attributes('title')).toBe(LONG_DIAGNOSTIC)
        expect(feedback.classes()).toContain('cn-statusbar__segment--truncate')

        const schema = wrapper.find('[data-schema]')
        expect(schema.text()).toContain('schema 声明被拒')
        expect(schema.attributes('title')).toBe(schema.text())
        expect(schema.classes()).toContain('cn-statusbar__segment--truncate')
        wrapper.unmount()
    })

    it('资源/保存段同款截断 + title 完整文案', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor, { resourceNote: LONG_RESOURCE_NOTE, saveState: 'dirty' })

        const resource = wrapper.find('[data-resource]')
        expect(resource.text()).toBe(LONG_RESOURCE_NOTE)
        expect(resource.attributes('title')).toBe(LONG_RESOURCE_NOTE)
        expect(resource.classes()).toContain('cn-statusbar__segment--truncate')

        const save = wrapper.find('[data-save]')
        expect(save.text()).toBe('● 未保存')
        expect(save.attributes('title')).toBe('● 未保存')
        expect(save.classes()).toContain('cn-statusbar__segment--truncate')
        wrapper.unmount()
    })

    it('长诊断在场时缩放/选中/几何读数段仍保号在场，不挂截断类', async () => {
        const editor = makeEditor()
        editor.setSelection(['layers', 0])
        const wrapper = mountBar(editor, { feedback: LONG_DIAGNOSTIC })
        await wrapper.vm.$nextTick()

        expect(wrapper.find('[data-zoom]').text()).toBe('100%')
        expect(wrapper.find('[data-selection]').text()).toBe('图层 0')
        expect(wrapper.find('[data-geometry]').text()).toBe('x=0 y=0 · 100×50 · 左上锚')
        for (const hook of ['[data-zoom]', '[data-selection]', '[data-geometry]']) {
            expect(wrapper.find(hook).classes()).not.toContain('cn-statusbar__segment--truncate')
        }
        wrapper.unmount()
    })
})

describe('StatusBar：极窄容器收缩梯次（overlay-viewport-fit FR-1，场景 S8 状态栏面）', () => {
    /** jsdom 零布局不算 SFC scoped 样式表（theme.test.ts 读样式文本结构断言
     *  先例）：梯次档位是样式契约，期望值独立留痕于此——收缩次序（票内定序）：
     *  反馈段最先后缩（spec 拍板），其后 schema 被拒明细 → 资源 → 保存依次让位，
     *  读数段不入梯次（min-width:auto 缺省不缩，保号），不设隐藏段 */
    const LADDER: ReadonlyArray<[string, number]> = [
        ['--feedback', 8],
        ['--schema', 5],
        ['--resource', 3],
        ['--save', 1],
    ]

    // jsdom 环境下全局 URL 会把 file 基解析成 http，import.meta.url 相对解析不可用
    // （theme.test.ts 先例不适用）：改用包根相对路径（vitest cwd = 包根）
    const statusBarStyle = readFileSync('src/status-bar/StatusBar.vue', 'utf8')
    const styleBlock = statusBarStyle.slice(
        statusBarStyle.indexOf('<style scoped>') + '<style scoped>'.length,
        statusBarStyle.indexOf('</style>'),
    )
    /** 朴素分块（块前注释先剥掉）：按 `}` 切，`{` 前是选择器、后是块体 */
    const blocksOf = styleBlock
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('}')
        .slice(0, -1)

    const ruleBodyOf = (selectorPart: string): string | undefined => {
        const chunk = blocksOf.find((c) => c.includes(selectorPart))
        return chunk === undefined ? undefined : chunk.slice(chunk.indexOf('{') + 1)
    }

    it('截断规则：min-width:0 放行收缩 + overflow:hidden + 省略号（nowrap 已在基类）', () => {
        const body = ruleBodyOf('cn-statusbar__segment--truncate')
        expect(body, '缺 --truncate 规则').toBeDefined()
        expect(body).toContain('min-width: 0')
        expect(body).toContain('overflow: hidden')
        expect(body).toContain('text-overflow: ellipsis')
        const baseBody = ruleBodyOf('.cn-statusbar__segment {')
        expect(baseBody, '缺分段基类规则').toBeDefined()
        expect(baseBody).toContain('white-space: nowrap')
    })

    it('收缩梯次按定序降档（反馈 8 > 明细 5 > 资源 3 > 保存 1），读数基类不入梯次', () => {
        for (const [modifier, shrink] of LADDER) {
            const body = ruleBodyOf(`cn-statusbar__segment${modifier}`)
            expect(body, `缺 ${modifier} 梯次规则`).toBeDefined()
            expect(body).toContain(`flex-shrink: ${shrink}`)
        }
        // 梯次单调递减 = 极窄下收缩次序确定（反馈最先，保存殿后）
        const values = LADDER.map(([, shrink]) => shrink)
        for (let i = 1; i < values.length; i += 1) {
            expect(values[i - 1]!).toBeGreaterThan(values[i]!)
        }
        // 基类（读数段消费）不带 flex-shrink：min-width:auto 缺省不缩，保号
        const baseBody = ruleBodyOf('.cn-statusbar__segment {')
        expect(baseBody).toBeDefined()
        expect(baseBody).not.toContain('flex-shrink')
        expect(baseBody).not.toContain('min-width')
    })
})

describe('StatusBar：瞬时反馈段（包内单例补位，kbd-nav 工单 05）', () => {
    it('宿主沉默时显示 useTransientFeedback 瞬时文案（canvas 域拖放降级等），清空即隐藏', async () => {
        const editor = makeEditor()
        const wrapper = mountBar(editor)
        expect(wrapper.find('[data-feedback]').exists()).toBe(false)

        const feedback = useTransientFeedback()
        feedback.show('上传不可用：未接入上传实现，图片未添加')
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-feedback]').text()).toBe('上传不可用：未接入上传实现，图片未添加')

        feedback.clear()
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-feedback]').exists()).toBe(false)
        wrapper.unmount()
    })

    it('宿主注入文案优先（两路并存不互相覆盖），宿主清空后瞬时文案补位', async () => {
        const editor = makeEditor()
        const feedback = useTransientFeedback()
        feedback.show('包内瞬时')
        const wrapper = mountBar(editor, { feedback: '宿主动作读数' })
        expect(wrapper.find('[data-feedback]').text()).toBe('宿主动作读数')

        await wrapper.setProps({ feedback: '' })
        await wrapper.vm.$nextTick()
        expect(wrapper.find('[data-feedback]').text()).toBe('包内瞬时')
        wrapper.unmount()
    })
})
