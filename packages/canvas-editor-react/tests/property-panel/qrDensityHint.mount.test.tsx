// @vitest-environment jsdom
/**
 * QR 密度提示的属性面板呈现镜像（seam 3 挂载，vue 侧同构镜像）：选中小盒 QR
 * 在二维码内容字段旁呈现不可扫提示与建议盒宽数值；盒放大越过阈值后提示消失；
 * 密度达标/非 QR 层无提示。密度判定逻辑不在本包——数值断言来自手算算例
 * （'A' @ ECC H → 21 模块：30 文档盒 @ zoom 0.5 → 屏 15px ≈ 0.71px/模块 < 2px
 * → 建议盒宽 ceil(42/0.5) = 84；放大到 84 → 屏 42px 恰 2px/模块 → 可扫）。
 */
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { EditorSession, type FrameScheduler, type Layer } from '@hankchen/canvas-editor'

import { qrLayer, textLayer } from '../../../canvas-editor/tests/support/fixtures'

import { PropertyPanel } from '../../src/property-panel/PropertyPanel'

afterEach(cleanup)

const nullScheduler: FrameScheduler = () => () => {}

function mountPanel(layers: readonly Layer[], zoom: number): EditorSession {
    const editor = new EditorSession({ scheduleFrame: nullScheduler })
    editor.openDocument({ width: 800, height: 600, background: null, layers: [...layers] })
    act(() => {
        editor.store.setViewport({ x: 0, y: 0, zoom })
        editor.setSelection(['layers', 0])
    })
    render(<PropertyPanel editor={editor} />)
    return editor
}

/** 二维码内容字段行下的可见密度提示（面板语境唯一 hint 通道） */
const densityHint = (): HTMLElement | null => document.querySelector<HTMLElement>('.cn-prop-field__hint')

describe('QR 密度提示呈现（面板镜像，判定数据来自共享评估纯函数）', () => {
    it('选中小盒 QR：内容字段旁呈现不可扫提示与建议盒宽数值（手算 84）', () => {
        mountPanel([qrLayer({ value: 'A', shape: { width: 30, height: 30 } })], 0.5)
        const hint = densityHint()
        expect(hint, '密度提示行在场').toBeTruthy()
        expect(hint!.textContent).toContain('84')
    })

    it('盒放大越过阈值（宽 84 @ zoom 0.5 = 2px/模块）：提示消失', () => {
        const editor = mountPanel([qrLayer({ value: 'A', shape: { width: 30, height: 30 } })], 0.5)
        expect(densityHint()).toBeTruthy()
        act(() => {
            editor.updateSpec(['layers', 0], ['shape', 'width'], 84)
        })
        expect(densityHint(), '越阈后提示行退场').toBeNull()
    })

    it('密度达标 QR 不渲染密度提示（42 盒 zoom 1 = 恰 2px/模块）', () => {
        mountPanel([qrLayer({ value: 'A', shape: { width: 42, height: 42 } })], 1)
        expect(densityHint()).toBeNull()
    })

    it('非 QR 层（文本）不渲染密度提示', () => {
        mountPanel([textLayer()], 0.5)
        expect(densityHint()).toBeNull()
    })

    it('超容量长文本 QR（出不了码）：面板不抛、无密度提示行（评估降级）', () => {
        // 2000 字节 @ ECC H 超 version 40 容量上限（1273 字节）：评估底层生成抛错，
        // 呈现面须降级无提示（与物化端同场景按 failed 处理同语义），异常不进渲染路径
        mountPanel([qrLayer({ value: 'A'.repeat(2000), shape: { width: 300, height: 300 } })], 1)
        expect(densityHint()).toBeNull()
    })
})
