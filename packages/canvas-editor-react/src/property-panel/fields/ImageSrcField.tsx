/**
 * ImageSrcField：图片资源地址控件（imageSrc，静态值上传形态；vue 包
 * fields/ImageSrcField.vue 同源镜像）。
 *
 * 全形态（上传缝在场且非表达式态）：缩略图框（空值 = 上传入口，选文件经内核
 * uploadImage 动作换引用）+ 紧凑路径行（复用 TextField 的 IME 守卫与提交语义，
 * 兼作精确回显与外链/相对路径手写通道）。上传完成以收口提交引用——走
 * updateData 字面接管管线，一步历史；失败不上报 change，错误挂入口提示（与
 * FontField 同门）。源图内在尺寸只读展示随缩略图装载在场（image-fit 工单 05
 * 搭车项：像素 + 宽高比，判断 cover/contain 的直接依据）。
 *
 * 表达式态（ADR 0020）：资源表达式必须恰为单个裸路径片段——退化 TextField 换
 * 装级联路径选择器（复用 resourceValue 控件的拆装壳：`{{path}}` ⇄ 裸路径，存
 * 量违例原文只读回显，菜单点选整值替换；纯菜单点选不设手输缝）。上传通道在
 * 表达式态不存在（写引用会字面接管清标记）。静态态（缩略图 + 上传 + 路径行）
 * 不动。
 */
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'

import { uploadFileFromDom } from '../../shared/uploadFile'
import type { FieldControlProps } from '../controls'
import { injectImageUpload } from '../imageUpload'
import { intrinsicSizeLabel } from './intrinsicSize'
import { ResourceValueField } from './ResourceValueField'
import { TextField } from './TextField'

export function ImageSrcField({
    field,
    modelValue,
    className,
    dataMode,
    resourceStatus,
    source,
    disabled,
    onInput,
    onChange,
}: FieldControlProps): ReactNode {
    const model = typeof modelValue === 'string' ? modelValue : null
    const upload = injectImageUpload()

    /** 全形态 = 上传缝在场（宿主注入了 uploadHandler）且非表达式态（写引用会字面接管清标记） */
    const full = upload !== null && upload.canUpload && dataMode !== 'expression'

    const hasValue = typeof model === 'string' && model !== ''

    /** 物化态角标：done 与无记录（宿主未桥接 = 不可知）都不假报 */
    const statusBadge = resourceStatus === 'pending' ? '装载中' : resourceStatus === 'failed' ? '失败' : null

    // 上传入口状态：uploading 防连点；失败消息挂入口 title（面板行内不放错误块）
    const [uploading, setUploading] = useState(false)
    const [uploadError, setUploadError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement | null>(null)

    // 源图内在尺寸读数（image-fit 工单 05 搭车项）：随缩略图装载自然获得（img
    // 的 load 事件携带 naturalWidth/Height），src 变更即撤（旧图读数不残留，
    // 重装载更新），装载失败不显示。只读展示零提交面
    const [intrinsic, setIntrinsic] = useState<{ width: number; height: number } | null>(null)
    const intrinsicLabel = intrinsic === null ? null : intrinsicSizeLabel(intrinsic.width, intrinsic.height)

    useEffect(() => {
        setIntrinsic(null)
    }, [model])

    function onThumbLoad(event: ChangeEvent<HTMLImageElement>): void {
        const el = event.target
        setIntrinsic(el.naturalWidth > 0 && el.naturalHeight > 0 ? { width: el.naturalWidth, height: el.naturalHeight } : null)
    }

    function onPick(): void {
        setUploadError(null)
        fileInputRef.current?.click()
    }

    async function onFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
        const inputEl = event.target
        const file = inputEl.files?.[0]
        inputEl.value = '' // 同一文件可重选
        if (upload === null || file === undefined || uploading) return
        setUploading(true)
        try {
            const assetRef = await upload.uploadImage(await uploadFileFromDom(file))
            // null = 内核防御语义（文档未打开不产生上传副作用），不提交
            if (assetRef !== null) onChange(assetRef)
        } catch (error) {
            setUploadError(error instanceof Error ? error.message : String(error))
        } finally {
            setUploading(false)
        }
    }

    if (full) {
        return (
            <div className={`flex flex-col gap-1.5${className !== undefined ? ` ${className}` : ""}`}>
                <button
                    type="button"
                    className="cn-imagesrc__thumb relative flex h-16 w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-cn-field-line bg-cn-field/40 text-[11px] leading-none text-cn-muted transition-colors duration-100 hover:border-cn-muted/40 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={uploading}
                    title={uploadError ?? (hasValue ? '点击替换图片' : '点击上传图片')}
                    data-upload-error={uploadError ?? undefined}
                    onClick={onPick}
                >
                    {hasValue && (
                        // eslint-disable-next-line @next/next/no-img-element -- 绑定层原生 img（缩略图装载读数）
                        <img
                            src={model ?? undefined}
                            className="absolute inset-0 size-full object-cover"
                            alt=""
                            onLoad={onThumbLoad}
                            onError={() => setIntrinsic(null)}
                        />
                    )}
                    {statusBadge !== null && (
                        <span
                            className={`cn-imagesrc__status absolute right-1 top-1 rounded bg-cn-bg-elevated/90 px-1 py-0.5 text-[10px] leading-none ${
                                resourceStatus === 'failed' ? 'text-red-400' : 'text-cn-muted'
                            }`}
                            data-status={resourceStatus}
                        >
                            {statusBadge}
                        </span>
                    )}
                    {!hasValue && <span className="relative">{uploading ? '…' : uploadError !== null ? '!' : '点击上传图片'}</span>}
                </button>
                <input ref={fileInputRef} type="file" className="hidden" accept="image/*" onChange={onFileChange} />
                <div className="flex items-center gap-1.5">
                    <TextField
                        field={field}
                        className={className}
                        modelValue={model ?? ''}
                        onInput={onInput}
                        onChange={onChange}
                        onSubCommit={() => undefined}
                    />
                    {hasValue && (
                        <button
                            type="button"
                            className="cn-imagesrc__clear h-7 shrink-0 rounded-md border border-cn-field-line bg-cn-field px-2 text-[11px] leading-none text-cn-fg transition-colors duration-100 hover:border-cn-muted/40"
                            title="清除图片（资源地址置空）"
                            onClick={() => onChange('')}
                        >
                            清除
                        </button>
                    )}
                </div>
                {/* 源图内在尺寸只读展示：像素 + 宽高比，判断 cover/contain 的直接
                    依据；随缩略图装载在场，降级/表达式形态无读数 */}
                {intrinsicLabel !== null && <span className="cn-imagesrc__intrinsic text-[11px] leading-4 text-cn-muted">源图 {intrinsicLabel}</span>}
            </div>
        )
    }
    if (dataMode === 'expression') {
        return (
            <ResourceValueField
                field={field}
                className={className}
                modelValue={model}
                dataMode="expression"
                source={source ?? null}
                disabled={disabled}
                onInput={onInput}
                onChange={onChange}
                onSubCommit={() => undefined}
            />
        )
    }
    return (
        <TextField
            field={field}
            className={className}
            modelValue={model ?? ''}
            onInput={onInput}
            onChange={onChange}
            onSubCommit={() => undefined}
        />
    )
}
