/**
 * 状态栏域出口（vue 包 status-bar/index.ts 同源镜像）：全壳读数归口——缩放/选中
 * 路径/坐标尺寸/物化进行数/schema 声明态/保存态/瞬时反馈。物化计数与资源/保存/
 * 反馈文案经宿主注入（红线禁直连 browser-renderer），坐标与 schema 段组件内部
 * 直读内核切片。图层路径/坐标展示格式化随段导出。
 */
export { formatLayerPath } from './layerPathLabel'
export { formatLayerGeometry } from './layerGeometryLabel'
export { StatusBar } from './StatusBar'
