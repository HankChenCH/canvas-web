/**
 * 图层面板域出口（vue 包 layer-panel/index.ts 同源镜像）：图层面板组件、共享模板
 * 行路径表单（TemplateTableForm——面板菜单与工具栏弹层共用）、订阅切片桥
 * （useLayerPanel + dragover 落点纯函数）与新增菜单数据面（ADD_MENU/ADD_LAYER_MENU
 * ——工具栏「＋插入▾」同源消费；面板树形 PANEL_ADD_MENU 挂预设二级，两族预设清单
 * 面板专用且只入二级）。
 */
export { LayerPanel } from './LayerPanel'
export { TemplateTableForm } from './TemplateTableForm'
export { isUpperHalf, useLayerPanel, type LayerPanelBinding } from './useLayerPanel'
export {
    ADD_LAYER_MENU,
    ADD_MENU,
    ADD_RATIO_PRESET_MENU,
    ADD_TEXT_PRESET_MENU,
    PANEL_ADD_MENU,
    type AddMenuKind,
    type AddRatioPresetKind,
    type AddTextPresetKind,
    type PanelAddMenuEntry,
} from './addMenu'
