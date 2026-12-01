/**
 * useDocumentExchange：文档交换 hook（spec 20261201-d840 FR-9，实现决策 4）。
 *
 * 载入 → 编辑 → 取出走内核 EditorSession 既有公共面（与 Vue 宿主同一 API 语义：
 * vue 宿主 = decodeGraph → editor.openDocument / editor.store.doc → encodeGraph），
 * 绑定不新造文档协议——wire graph 格式由编解码器决定，hook 只接线不动格式。
 *
 * 编解码器经参数注入（本包红线：只依赖 editor 内核，不得绕过内核直连 canvas——
 * decodeGraph/encodeGraph 住 @hankchen/canvas，由宿主传入；内核契约即「解码在
 * 宿主侧完成，内核只消费领域结构」）。README 给出标准注入（@hankchen/canvas
 * 同名函数），换实现即换文档协议，非本 hook 职责面。
 *
 * 错误语义（FR-9 异常流）：载入非法文档时 decode 的既有校验错误原样上抛
 * （JSON 语法错误在宿主 JSON.parse 处、图非法错误带指认原因的消息），不静默、
 * 不吞错；decode 成功前编辑会话零触碰（不渲染半态），decode 成功即 openDocument
 * 整体替换（内核 openDocument 语义：ui 会话态一并重置，与 vue 宿主一致）。内核
 * 宽进解码（缺键/字符串数字）同样透传，不额外收紧。
 *
 * 稳定依赖：codec 经 latest-ref 消化（宿主内联字面量不撕裂回调引用），返回的
 * 操作函数只随 editor 变化；doc 快照经 useDoc 切片桥（useSyncExternalStore）。
 */
import { useCallback, useEffect, useRef } from 'react'

import type { Canvas, EditorSession } from '@hankchen/canvas-editor'

import { useDoc } from './useDoc'

/** 文档编解码器（wire 数据 ↔ 领域文档）；标准实现 = @hankchen/canvas 的
 *  decodeGraph/encodeGraph（与 vue 宿主同源，见 README 最小用法） */
export interface DocumentCodec {
    /** wire 数据 → 领域文档；非法数据抛错并指认原因（既有校验语义的来源） */
    decode: (input: unknown) => Canvas
    /** 领域文档 → wire 数据（canonical 编码，取出侧） */
    encode: (canvas: Canvas) => unknown
}

export interface DocumentExchange {
    /** 当前文档响应式快照（null = 会话无文档），doc 通知驱动（编辑/undo/载入） */
    doc: Canvas | null
    /**
     * 载入：raw（wire 数据）→ decode → editor.openDocument 整体替换。
     * decode 抛错即原样上抛（指认原因），会话状态零触碰；成功返回载入的文档。
     */
    loadDocument(raw: unknown): Canvas
    /** 取出：当前文档 canonical encode；会话无文档返回 null */
    extractDocument(): unknown | null
}

export function useDocumentExchange(editor: EditorSession, codec: DocumentCodec): DocumentExchange {
    const doc = useDoc(editor)

    // latest-ref：codec 引用变化不撕裂操作函数（宿主内联字面量安全）
    const codecRef = useRef(codec)
    useEffect(() => {
        codecRef.current = codec
    })

    const loadDocument = useCallback(
        (raw: unknown): Canvas => {
            const canvas = codecRef.current.decode(raw)
            editor.openDocument(canvas)
            return canvas
        },
        [editor],
    )

    const extractDocument = useCallback((): unknown | null => {
        const current = editor.store.doc
        return current === null ? null : codecRef.current.encode(current)
    }, [editor])

    return { doc, loadDocument, extractDocument }
}
