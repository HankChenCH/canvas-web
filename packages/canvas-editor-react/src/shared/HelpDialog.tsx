/**
 * HelpDialog：快捷键帮助面板（vue 包 shared/HelpDialog.vue 同源镜像，shared 域）。
 *
 * - 开合态来自 useShortcutsHelp() 单例（⌘/ 与状态栏「快捷键」按钮双入口共享），
 *   组件自身不持状态；宿主挂载一次即接通两个入口；
 * - portal body + fixed 居中模态：遮罩点击 / Escape / ✕ 三路关闭（Escape 的
 *   window 监听随开合挂卸——Escape 不在注册表键位之列，无冲突）；
 * - 自带令牌块：portal 后脱离宿主 DOM 子树，--cn-* 同值自带（HelpDialog.css），
 *   不依赖宿主接线也不渗漏；
 * - 内容两组：① 注册表动作——bindings 注入缝缺省 DEFAULT_EDITOR_SHORTCUTS
 *   （注册表是键位唯一事实源，后续新动作自动入面板），按 group 分节、展示名归
 *   本包（shortcutsHelp）；键位符号按平台渲染（platform 注入缝缺省侦测）；
 *   ② 内置交互静态清单——画布表面的手势语义（滚轮缩放/空格平移/画拉建层流程/
 *   双击编辑/Escape/方向键微调/Tab 循环），不在注册表键位之列，静态文案随组件。
 */
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { DEFAULT_EDITOR_SHORTCUTS, type EditorShortcutBinding } from '@hankchen/canvas-editor'

import { useShortcutsHelp } from './useShortcutsHelp'
import {
    SHORTCUT_GROUP_LABELS,
    SHORTCUT_GROUP_ORDER,
    detectShortcutPlatform,
    shortcutKeyLabel,
    type ShortcutPlatform,
} from './shortcutsHelp'
import './HelpDialog.css'

export interface HelpDialogProps {
    /** 注册表注入缝：缺省内核缺省集；宿主扩展键位后传定制集即自动入面板 */
    bindings?: readonly EditorShortcutBinding[]
    /** 平台注入缝（键位符号形态）；缺省按 navigator 侦测 */
    platform?: ShortcutPlatform
}

/** 内置交互静态清单（画布手势文案；不入注册表的导航/编辑面） */
const INTERACTIONS: readonly { gesture: string; text: string }[] = [
    { gesture: 'Ctrl/⌘ + 滚轮', text: '缩放画布（以指针为中心，5%–800%）' },
    { gesture: '空格拖动', text: '平移画布（中键拖拽、左键拖空白同效）' },
    {
        gesture: '面板菜单 / T·G·Q·I',
        text: '画拉建层：点层型或按键武装 → 画布拖拽定落位与尺寸（位移小于死区 = 点击兜底缺省尺寸）→ 自动选中、文本直打；Esc 取消',
    },
    { gesture: '双击', text: '就地编辑文本' },
    { gesture: 'Esc', text: '退出编辑 / 解除武装 / 关闭弹层 / 选择逐级升级（格→行→表）' },
    { gesture: '方向键', text: '微调选中图层 1px（按住 Shift 大步 10px）' },
    { gesture: 'Tab / ⇧Tab', text: '在根图层间循环选层（跳过隐藏与锁定）' },
]

export function HelpDialog({ bindings = DEFAULT_EDITOR_SHORTCUTS, platform }: HelpDialogProps): ReactNode {
    const { open, close } = useShortcutsHelp()
    const resolvedPlatform: ShortcutPlatform = platform ?? detectShortcutPlatform()

    useEffect(() => {
        if (open === false) return
        function onKeydown(event: KeyboardEvent): void {
            if (event.key === 'Escape') close()
        }
        window.addEventListener('keydown', onKeydown)
        return () => window.removeEventListener('keydown', onKeydown)
    }, [open, close])

    if (open === false) return null

    /** 注册表按 group 分节（空节不渲染；节内条目序 = 注册表声明序） */
    const sections = SHORTCUT_GROUP_ORDER.map((group) => ({
        group,
        label: SHORTCUT_GROUP_LABELS[group],
        bindings: bindings.filter((binding) => binding.group === group),
    })).filter((section) => section.bindings.length > 0)

    return createPortal(
        <div className="cn-help" data-help-overlay onPointerDown={(event) => {
            if (event.target === event.currentTarget) close()
        }}>
            <div className="cn-help__panel" role="dialog" aria-modal="true" aria-label="快捷键帮助" data-help-dialog>
                <header className="cn-help__header">
                    <h2 className="cn-help__title">快捷键</h2>
                    <button type="button" className="cn-help__close" data-help-close aria-label="关闭快捷键帮助" onClick={close}>
                        ✕
                    </button>
                </header>
                <div className="cn-help__body">
                    {sections.map((section) => (
                        <section key={section.group} className="cn-help__section" data-help-group={section.group}>
                            <h3 className="cn-help__section-title">{section.label}</h3>
                            <ul className="cn-help__list">
                                {section.bindings.map((binding) => (
                                    <li
                                        key={`${binding.action}:${binding.combo.key}`}
                                        className="cn-help__row"
                                        data-help-shortcut
                                    >
                                        <span className="cn-help__label">{binding.label}</span>
                                        <kbd className="cn-help__keys">{shortcutKeyLabel(binding.combo, resolvedPlatform)}</kbd>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                    <section className="cn-help__section" data-help-interactions>
                        <h3 className="cn-help__section-title">内置交互</h3>
                        <ul className="cn-help__list">
                            {INTERACTIONS.map((row) => (
                                <li key={row.gesture} className="cn-help__row" data-help-interaction>
                                    <span className="cn-help__label">{row.text}</span>
                                    <kbd className="cn-help__keys">{row.gesture}</kbd>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </div>
        </div>,
        document.body,
    )
}
