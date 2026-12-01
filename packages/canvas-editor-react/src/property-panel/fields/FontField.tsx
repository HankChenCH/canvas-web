/**
 * FontField：字体选择控件（vue 包 fields/FontField.vue 同源镜像）。
 *
 * - 宿主注入 fontPicker 缝（FONT_PICKER_KEY）时渲染下拉：内置默认字体 + 字体
 *   清单（内核 FontCatalog：内置清单可配置、自定义上传实时联动）；当前引用不
 *   在清单时原样附加选项（不静默改写文档值）。canUpload 时附本机字体上传：
 *   内核 uploadFont（引用入清单）→ 收口把引用落到当前文本层，一次上传 = 一步
 *   历史。上传失败不上报 change，错误消息挂按钮提示（面板行内不放错误块）。
 * - 未注入：退化为文本输入（原始引用手输）——宿主没接清单/上传也能编辑。
 */
import { useRef, useState, type ChangeEvent, type CompositionEvent, type ReactNode } from 'react'

import { injectFontPicker } from '../../shared/fontPicker'
import { uploadFileFromDom } from '../../shared/uploadFile'
import { fieldBase, textField } from '../controlStyles'
import type { FieldControlProps } from '../controls'

export function FontField({ field, modelValue, className, onInput, onChange }: FieldControlProps): ReactNode {
    const current = typeof modelValue === 'string' ? modelValue : ''
    const picker = injectFontPicker()

    /** 下拉选项：内置默认（空引用）+ 清单条目 + 清单外的当前引用原样保留 */
    function options(): Array<{ label: string; value: string }> {
        if (picker === null) return []
        const list: Array<{ label: string; value: string }> = [{ label: '内置默认字体', value: '' }]
        for (const entry of picker.entries) {
            if (entry.ref !== '') list.push({ label: entry.label, value: entry.ref })
        }
        if (current !== '' && !list.some((option) => option.value === current)) {
            list.push({ label: `${describeRef(current)}（清单外引用）`, value: current })
        }
        return list
    }

    /** 引用的展示名：内联数据走语义描述，URL/路径取尾段（避免长串撑爆面板） */
    function describeRef(ref: string): string {
        if (ref.startsWith('data:')) return '自定义字体（内联）'
        const tail = ref.split('/').pop()
        return tail !== undefined && tail !== '' ? tail : ref
    }

    function onSelectChange(event: ChangeEvent<HTMLSelectElement>): void {
        onChange(event.target.value)
    }

    // 退化形态的文本输入：IME 合成中不实时提交（与 TextField 同款守卫）
    const composingRef = useRef(false)

    function onTextLive(event: ChangeEvent<HTMLInputElement>): void {
        if (composingRef.current || (event.nativeEvent as InputEvent).isComposing === true) return
        onInput(event.target.value)
    }

    function onCompositionStart(): void {
        composingRef.current = true
    }

    function onCompositionEnd(event: CompositionEvent<HTMLInputElement>): void {
        composingRef.current = false
        onInput((event.target as HTMLInputElement).value)
    }

    function onTextFinish(event: ChangeEvent<HTMLInputElement>): void {
        composingRef.current = false
        onChange(event.target.value)
    }

    /** 上传入口状态：uploading 防连点；失败消息挂按钮 title（不上报 change） */
    const [uploading, setUploading] = useState(false)
    const [uploadError, setUploadError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement | null>(null)

    function onUploadClick(): void {
        setUploadError(null)
        fileInputRef.current?.click()
    }

    async function onFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
        const inputEl = event.target
        const file = inputEl.files?.[0]
        inputEl.value = '' // 同一文件可重选
        if (picker === null || file === undefined || uploading) return
        setUploading(true)
        try {
            const fontRef = await picker.uploadFont(await uploadFileFromDom(file))
            onChange(fontRef)
        } catch (error) {
            setUploadError(error instanceof Error ? error.message : String(error))
        } finally {
            setUploading(false)
        }
    }

    if (picker === null) {
        // 退化形态：宿主未注入清单缝 → 文本输入（原始引用手输，与 TextField 同款）
        return (
            <input
                className={`cn-field ${textField}${className !== undefined ? ` ${className}` : ""}`}
                type="text"
                value={current}
                aria-label={field.label}
                onChange={onTextLive}
                onCompositionStart={onCompositionStart}
                onCompositionEnd={onCompositionEnd}
                onBlur={onTextFinish}
            />
        )
    }
    return (
        <div className={`flex flex-1 items-center gap-1.5${className !== undefined ? ` ${className}` : ""}`}>
            <select className={`cn-field cn-select ${fieldBase}`} value={current} onChange={onSelectChange} aria-label={field.label}>
                {options().map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                onChange={onFileChange}
            />
            {picker.canUpload && (
                <button
                    type="button"
                    className="h-7 shrink-0 rounded-md border border-cn-field-line bg-cn-field px-2 text-[11px] leading-none text-cn-fg transition-colors duration-100 hover:border-cn-muted/40 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={uploading}
                    title={uploadError ?? '上传本机字体（加入清单后可选）'}
                    data-upload-error={uploadError ?? undefined}
                    onClick={onUploadClick}
                >
                    {uploading ? '…' : uploadError !== null ? '!' : '上传'}
                </button>
            )}
        </div>
    )
}
