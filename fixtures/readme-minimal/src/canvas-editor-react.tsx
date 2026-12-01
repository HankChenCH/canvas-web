import { useRef } from 'react'
import '@hankchen/canvas-editor-react/theme.css'
import '@hankchen/canvas-editor-react/style.css'
import {
    CanvasSurface,
    LayerPanel,
    PropertyPanel,
    StatusBar,
    HelpDialog,
    useShortcuts,
    createRafScheduler,
} from '@hankchen/canvas-editor-react'
import { EditorSession } from '@hankchen/canvas-editor'
import { Canvas2DBackend, Materializer } from '@hankchen/canvas-browser-renderer'

const editor = new EditorSession({ scheduleFrame: createRafScheduler() })

function App() {
    const materializerRef = useRef<Materializer | null>(null)

    useShortcuts(editor)

    return (
        <div className="my-editor-shell">
            <LayerPanel editor={editor} />
            <CanvasSurface
                editor={editor}
                onReady={(surface) => {
                    const ctx = surface.contentCanvas.getContext('2d')
                    if (ctx === null) return
                    // 宿主装配渲染后端后打开文档（覆盖画笔等完整装配见仓库 playground react 目验页）
                    const backdrop = new Canvas2DBackend(ctx)
                    const materializer = new Materializer(backdrop)
                    editor.attachContentBackend(backdrop)
                    materializerRef.current = materializer
                    editor.openDocument({
                        width: 800,
                        height: 600,
                        background: null,
                        layers: [],
                    })
                    const doc = editor.store.doc
                    if (doc !== null) materializer.materialize(doc)
                }}
            />
            <PropertyPanel editor={editor} />
            <StatusBar editor={editor} />
            <HelpDialog />
        </div>
    )
}

import { decodeGraph, encodeGraph } from '@hankchen/canvas'
import { useDocumentExchange } from '@hankchen/canvas-editor-react'

function DocActions({ editor }: { editor: EditorSession }) {
    const exchange = useDocumentExchange(editor, { decode: decodeGraph, encode: encodeGraph })

    const load = (wireText: string) => {
        // 非法文档原样抛错（JSON 语法错误 / 未知图层类型 / 模板双键冲突……消息指认原因），
        // 抛错时会话状态零触碰，不渲染半态
        exchange.loadDocument(JSON.parse(wireText))
    }

    const save = () => {
        const wire = exchange.extractDocument() // 当前文档 canonical wire graph；无文档为 null
        if (wire !== null) console.log(JSON.stringify(wire))
    }

    return (
        <>
            <button onClick={() => load(initialDocText)}>载入</button>
            <button onClick={save}>取出</button>
        </>
    )
}
