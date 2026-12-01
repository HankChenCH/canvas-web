/**
 * 属性面板域出口（vue 包 property-panel/index.ts 同源镜像）：schema 驱动面板
 * ——字段描述注册表（fieldSchema）与领域类型、面板组件与动态控件分发器、面板
 * 订阅切片桥（usePropertyPanel）、动态控件注册表（controls）、Tailwind 类名
 * 常量（controlStyles，包内私有）、图片上传注入缝（imageUpload）。字体清单注
 * 入缝（fontPicker）住 shared 域——此处具名转发保持既有出口面不变。
 */
export {
    CANVAS_FIELD_SECTIONS,
    FIELD_SECTIONS_BY_TYPE,
    fieldSectionsForPath,
    fieldSectionsForType,
    layerRoleAt,
    readField,
    type FieldControl,
    type FieldDef,
    type FieldReadResult,
    type FieldSection,
    type LayerRole,
} from './fieldSchema'
export { controlRegistry, type FieldControlProps } from './controls'
export { FONT_PICKER_KEY, injectFontPicker, type FontPickerContext } from '../shared/fontPicker'
export { IMAGE_UPLOAD_KEY, injectImageUpload, type ImageUploadContext } from './imageUpload'
export { usePropertyPanel, type PropertyPanelBinding } from './usePropertyPanel'
export { PropertyField } from './PropertyField'
export { PropertyPanel } from './PropertyPanel'
