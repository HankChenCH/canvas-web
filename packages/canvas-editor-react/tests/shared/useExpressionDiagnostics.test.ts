/**
 * 表达式语法诊断提示（useExpressionDiagnostics 模块的消息面，shared 域切片）：
 * kind → 中文短语映射 + 汇总文案（多处取首条带计数）；资源字段绑定门引导与
 * 资源单值门提示按修复通道分流（hasSource）。期望值为措辞字面（对齐权威端
 * 消息面，vue 版同语），诊断结构来自内核 expressionDiagnostics。
 */
import { describe, expect, it } from 'vitest'

import { expressionDiagnostics, resourcePathDiagnostics } from '@hankchen/canvas-editor'

import {
    RESOURCE_BINDING_HINT,
    expressionDiagnosticHint,
    resourceDiagnosticHint,
} from '../../src/shared/useExpressionDiagnostics'

describe('expressionDiagnosticHint：消息面', () => {
    it('无诊断返回空串', () => {
        expect(expressionDiagnosticHint([])).toBe('')
    })

    it('单条诊断：表达式语法错误 + kind 中文短语（对齐权威端措辞）', () => {
        const diagnostics = expressionDiagnostics('{{}}')
        expect(diagnostics.length).toBeGreaterThan(0)
        expect(expressionDiagnosticHint(diagnostics)).toBe('表达式语法错误：空的表达式片段')
    })

    it('多条诊断取首条 kind 带计数', () => {
        const diagnostics = expressionDiagnostics('{{}} {{order..}}')
        expect(diagnostics.length).toBeGreaterThan(1)
        const hint = expressionDiagnosticHint(diagnostics)
        expect(hint).toContain('处表达式语法错误：')
    })

    it('资源门 kind 也在映射面（拼接子类措辞；资源诊断走内核资源单值门）', () => {
        const concatenated = expressionDiagnosticHint(resourcePathDiagnostics('{{前缀{{row.a}}}}'))
        expect(concatenated).toContain('资源内容必须是单个字段路径')
        expect(expressionDiagnosticHint(resourcePathDiagnostics('{{date(row.x)}}'))).toContain(
            '资源内容不支持函数调用',
        )
    })
})

describe('资源字段提示分流（呈现面）', () => {
    it('RESOURCE_BINDING_HINT：声明未注入时选择器无菜单的缺席原因说明', () => {
        expect(RESOURCE_BINDING_HINT).toBe('绑定数据源后可选择字段')
    })

    it('resourceDiagnosticHint：菜单在场指向点选、缺席指向绑定（修复通道分流）', () => {
        expect(resourceDiagnosticHint(true)).toBe('资源内容需为单个字段引用，点击右侧按钮选择数据字段')
        expect(resourceDiagnosticHint(false)).toBe('当前内容不是字段引用，绑定数据源后可选择字段')
    })
})
