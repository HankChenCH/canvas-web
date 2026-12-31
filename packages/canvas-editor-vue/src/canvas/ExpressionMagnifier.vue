<script setup lang="ts">
/**
 * ExpressionMagnifier：表达式标记文本层的只读放大浮层（spec 20261231-2f46 FR-3）。
 *
 * - 触发 = 悬停或选中表达式标记文本层（hovered 优先于 selection——指针当下的
 *   目标优先，指针离开回落选中）；非表达式层（未标记 / 非文本层型）零触发；
 *   与编辑会话互斥——编辑中不出现（避免与编辑浮层、内容类型工具条叠置）。
 * - 内容 = 文档实例的源文全量原样：TextLayer.text 恒镜像表达式原文（内核打标
 *   写入口不变量），含全部 `{{ }}` 片段与换行，逐字符呈现——不读显示视图
 *   （显示视图只服务画布预览的收缩适配）。
 * - 呈现 = 固定可读字号（13px，与图层设定字号无关）+ 最大宽折行 + 超高滚动；
 *   定位走 placePopupInViewport 单点钳位（锚点 = 图层盒下缘，下方优先 → 上翻 →
 *   钳制画布表面内，贴边不裁），随相机/文档/宿主尺寸变化跟随重钳位。
 * - 事件面：根层透明点击面（TextEditingOverlay 同门），只有浮层本体可交互；
 *   浮层本体拦 wheel/pointer 系冒泡但不拦默认——滚轮滚动浮层内容不落到画布
 *   平移处理（Vue 原生 stop 原生语义，CODING_STANDARDS 绑定层浮层条目同款），
 *   指针停驻浮层上不更新画布悬停（触发目标不漂移，浮层不闪）。
 */
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'

import { resolveLayer, type EditorSession, type LayerPath } from '@hankchen/canvas-editor'

import { placePopupInViewport } from '../shared/popupPosition'
import { useViewport } from '../shared/useViewport'

/** 固定可读字号（px） */
const MAGNIFIER_FONT_SIZE_PX = 13

const props = defineProps<{ editor: EditorSession }>()

const rootRef = ref<HTMLElement | null>(null)
const popupRef = ref<HTMLElement | null>(null)

// ---- 触发面桥（ui 瞬态浅镜像 + 文档版本锚）：openDocument 重置族只发 doc 通知
//      （store 契约）→ doc 分支一并重读 ui 字段，useSelection 同门 ----
const hovered = shallowRef<LayerPath | null>(props.editor.store.ui.hovered)
const selection = shallowRef<LayerPath | null>(props.editor.store.ui.selection)
const editing = shallowRef(props.editor.store.ui.editing !== null)
const docVersion = shallowRef(0)
const unsubscribe = props.editor.subscribe((change) => {
    const relevant =
        change.scope === 'doc' ||
        (change.scope === 'ui' &&
            (change.branch === 'hovered' || change.branch === 'selection' || change.branch === 'editing'))
    if (!relevant) return
    if (change.scope === 'doc') docVersion.value += 1
    hovered.value = props.editor.store.ui.hovered
    selection.value = props.editor.store.ui.selection
    editing.value = props.editor.store.ui.editing !== null
})
// failSilently：测试可在无 effect scope 的环境调用
onScopeDispose(unsubscribe, true)

/**
 * 触发目标（null = 浮层不出现）：hovered 优先于 selection；表达式标记文本层才
 * 触发；编辑中恒闭。源文取文档实例镜像原文（全量原样）。
 */
const trigger = computed<{ path: LayerPath; source: string } | null>(() => {
    void docVersion.value // 文档写（源文镜像/图层几何变化）参与依赖收集
    if (editing.value) return null
    const path = hovered.value ?? selection.value
    const doc = props.editor.store.doc
    if (path === null || doc === null) return null
    const layer = resolveLayer(doc, path)
    if (layer === null || layer.type !== 'TextLayer' || layer.expression === null) return null
    return { path, source: layer.text }
})

// ---- 定位：表面本地坐标 + 表面盒即视口（工具条/右键菜单画布内浮层同口径） ----

const viewport = useViewport(props.editor)
const hostSize = shallowRef({ width: 0, height: 0 })
const position = shallowRef<{ top: number; left: number } | null>(null)

/** 重钳位（同步，flush post 时 DOM 已就绪——实测尺寸当帧可用，无竞态续体）；
 *  宿主视口随钳位同点量取（clientWidth 与 offsetWidth 同一布局读，无额外强排） */
function reposition(): void {
    measureHost()
    const target = trigger.value
    const box = target === null ? null : props.editor.layerBoxAt(target.path)
    if (target === null || box === null) {
        position.value = null
        return
    }
    const vp = viewport.value
    const anchor = {
        top: (box.y - vp.y) * vp.zoom,
        bottom: (box.y + box.height - vp.y) * vp.zoom,
        left: (box.x - vp.x) * vp.zoom,
    }
    // 量不到尺寸（首帧/降级）按原锚下方放——placePopupInViewport 既有语义
    const placed = placePopupInViewport({
        anchor,
        popupWidth: popupRef.value?.offsetWidth ?? 0,
        popupHeight: popupRef.value?.offsetHeight ?? 0,
        viewportWidth: hostSize.value.width,
        viewportHeight: hostSize.value.height,
    })
    position.value = placed
}

watch([trigger, viewport], reposition, { flush: 'post' })

/** 量取宿主视口（真实装配 = 画布表面盒，TextEditingOverlay getHost 同门） */
function measureHost(): void {
    const host = rootRef.value?.parentElement ?? null
    if (host === null) return
    hostSize.value = { width: host.clientWidth, height: host.clientHeight }
}

let hostObserver: ResizeObserver | null = null
onMounted(() => {
    const host = rootRef.value?.parentElement ?? null
    if (host !== null && typeof ResizeObserver === 'function') {
        hostObserver = new ResizeObserver(reposition)
        hostObserver.observe(host)
    }
})
onScopeDispose(() => hostObserver?.disconnect(), true)
</script>

<template>
    <div ref="rootRef" class="cn-magnifier-layer">
        <div
            v-if="trigger !== null"
            ref="popupRef"
            class="cn-magnifier"
            data-expression-magnifier
            :style="{
                top: `${position?.top ?? 0}px`,
                left: `${position?.left ?? 0}px`,
                fontSize: `${MAGNIFIER_FONT_SIZE_PX}px`,
            }"
            @wheel.stop
            @pointerdown.stop
            @pointermove.stop
            @pointerup.stop
        >{{ trigger.source }}</div>
    </div>
</template>

<style scoped>
.cn-magnifier-layer {
    position: absolute;
    inset: 0;
    /* 透明点击面：只有浮层本体可交互，画布事件不受阻 */
    pointer-events: none;
}

/* 用色消费 theme.css 共享令牌（.cn-surface 根类消费面级联取得，无需注册根类）；
   max-height + overflow auto = 超高滚动；pre-wrap 保换行原样 + 折行 */
.cn-magnifier {
    position: absolute;
    max-width: 320px;
    max-height: 240px;
    overflow: auto;
    padding: 6px 10px;
    border: 1px solid var(--cn-line-strong);
    border-radius: 6px;
    background: var(--cn-bar-bg);
    color: var(--cn-fg);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere; /* 长 token（路径/调用串）可断，不横向溢出 */
    user-select: none;
    pointer-events: auto;
}
</style>
