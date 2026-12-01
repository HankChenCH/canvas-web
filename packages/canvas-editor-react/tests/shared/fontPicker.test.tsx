// @vitest-environment jsdom
/**
 * 字体清单注入缝（fontPicker）：React Context 形态镜像——宿主 Provider 注入一次，
 * 控件树任意深度 useContext 取用；未注入返回 null（控件退化路径，FontField）。
 * FontField 的清单/上传行为归 property-panel 域控件测试，此处只钉缝的注入语义。
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createContext, useContext, type ReactNode } from 'react'

import type { FontCatalogEntry, UploadFile } from '@hankchen/canvas-editor'

import { FONT_PICKER_KEY, injectFontPicker, type FontPickerContext } from '../../src/shared/fontPicker'

/** 探针：经缝取上下文，读数打在 DOM 上（外部可观察） */
function Probe(): ReactNode {
    const picker = injectFontPicker()
    return <span data-probe>{picker === null ? 'uninjected' : `${picker.entries.length}:${picker.canUpload}`}</span>
}

const noopUpload = async (_file: UploadFile): Promise<string> => 'refs/uploaded.ttf'

describe('fontPicker 注入缝', () => {
    it('未注入（无 Provider）→ injectFontPicker 返回 null（控件退化为文本输入的前提）', () => {
        render(<Probe />)
        expect(screen.getByText('uninjected')).not.toBeNull()
    })

    it('Provider 注入一次，深层消费可取：清单长度与 canUpload 可读', () => {
        const entries: readonly FontCatalogEntry[] = [
            { label: '内置默认', ref: '' },
            { label: '演示字体', ref: '/fonts/demo.ttf' },
        ]
        const value: FontPickerContext = { entries, canUpload: true, uploadFont: noopUpload }
        render(
            <FONT_PICKER_KEY.Provider value={value}>
                <div>
                    <Probe />
                </div>
            </FONT_PICKER_KEY.Provider>,
        )
        expect(screen.getByText('2:true')).not.toBeNull()
    })

    it('KEY 是 React Context（Provider 面；缺省值 null 由未注入例钉住）', () => {
        expect(FONT_PICKER_KEY).toHaveProperty('Provider')
        void useContext // 引用保持（React 19 下 useContext 稳定导入面）
    })
})
