/**
 * 字体选择控件的宿主注入缝（vue 包 shared/fontPicker 同源镜像）：控件需要宿主
 * 级的字体清单与上传实现，而属性控件的 props 契约只有 field/modelValue——清单
 * 经 React Context 接线（宿主 Provider 注入一次，控件树任意深度可取）。宿主未
 * 注入时控件退化（面板字体控件退文本输入、工具条字体段退化内置默认+当前引用
 * 两态下拉）。
 *
 * 数据源接线内核（canvas-editor）：entries 来自 FontCatalog（内置清单可配置 +
 * 上传追加），uploadFont 即 EditorSession.uploadFont（经注入的 uploadHandler
 * 实现）——控件不持有任何上传实现。清单是普通快照值（宿主经 hook 侧切片持
 * 有，上传追加后 Provider 重渲染联动），非 vue 版的 Ref 形态。
 */
import { createContext, useContext } from 'react'

import type { FontCatalogEntry, UploadFile } from '@hankchen/canvas-editor'

export interface FontPickerContext {
    /** 字体清单（内置 + 自定义快照——上传追加后宿主重渲染实时联动） */
    readonly entries: readonly FontCatalogEntry[]
    /** 上传可用性（内核 canUpload：未注入 uploadHandler 即 false） */
    readonly canUpload: boolean
    /** 本机字体 → 可物化引用（内核 uploadFont：引用入清单后返回） */
    readonly uploadFont: (file: UploadFile) => Promise<string>
}

/** React Context 形态的注入键（vue 版 InjectionKey 的对位；缺省值 null） */
export const FONT_PICKER_KEY = createContext<FontPickerContext | null>(null)

/** 控件渲染内取注入缝；未注入返回 null（控件退化） */
export function injectFontPicker(): FontPickerContext | null {
    return useContext(FONT_PICKER_KEY)
}
