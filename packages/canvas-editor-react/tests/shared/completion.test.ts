/**
 * 表达式补全接受手术（applyCompletion，content-completion 工单 04/12）：把光标
 * 锚位前的替换域换成候选段——期望值手算（片段外壳 `{{…}}` 各 2 码元，内容区
 * [start+2, end-2)），非同实现逻辑。覆盖：尾部输入位（replaceLen 缺省 = partial
 * 长度）、桶候选整段重写（replaceLen）、光标回退（cursorBack）、漂移拒绝
 * （锚位文本 ≠ partial → null）、越界拒绝、尾随空白收整、open 片段。
 */
import { describe, expect, it } from 'vitest'

import {
    scanExpressionFragments,
    type ExpressionScanFragment,
    type ExpressionScanOpen,
} from '@hankchen/canvas-editor'

import { applyCompletion } from '../../src/shared/completion'

/** 取模板串的首个表达式片段（literal 不构成手术目标）；缺席即测试失败口 */
function fragmentOf(value: string): ExpressionScanFragment | ExpressionScanOpen {
    const part = scanExpressionFragments(value).parts.find((p) => p.kind !== 'literal')
    if (part === undefined) throw new Error(`测试造数无表达式片段：${value}`)
    return part
}

describe('applyCompletion：尾部输入位（replaceLen 缺省 = partial 长度）', () => {
    it('闭合片段内把 partial 换成候选段，光标落插入末尾', () => {
        // '{{row.|}}' 光标在 6（row. 后）；partial ''、候选 'name'
        const value = '{{row.}}'
        const fragment = fragmentOf(value)
        expect(fragment.kind).toBe('fragment')
        const applied = applyCompletion(value, fragment, 6, '', { segment: 'name' })
        expect(applied).toEqual({ value: '{{row.name}}', cursor: 10 }) // 2 + 4 = 插入末端（外壳 2 + 段 4）
    })

    it('输入中的 partial 被整体替换（锚位文本须等于 partial，否则拒绝）', () => {
        const value = '{{row.na}}'
        const fragment = fragmentOf(value)
        const applied = applyCompletion(value, fragment, 8, 'na', { segment: 'name' })
        expect(applied).toEqual({ value: '{{row.name}}', cursor: 10 })
    })

    it('锚位文本与 partial 不符（漂移）：手术拒绝返回 null', () => {
        const value = '{{row.na}}'
        const fragment = fragmentOf(value)
        expect(applyCompletion(value, fragment, 8, 'xyz', { segment: 'name' })).toBeNull()
    })

    it('光标越出内容区：锚位钳到内容终点（外壳字符不入替换域）', () => {
        const value = '{{row}}'
        const fragment = fragmentOf(value)
        // 光标在 8（}} 之后）：钳到内容终点 5；替换域 [5-3, 5) = 'row' == partial
        const applied = applyCompletion(value, fragment, 8, 'row', { segment: '$root' })
        expect(applied).toEqual({ value: '{{$root}}', cursor: 7 })
    })

    it('尾随空白收整：锚位前空白不算入替换域', () => {
        const value = '{{row. }}'
        const fragment = fragmentOf(value)
        // 光标 7（点后空格后）：尾随空白 1 位收整 → exprEnd 6，替换域 = '.'…空 partial
        const applied = applyCompletion(value, fragment, 7, '', { segment: 'name' })
        expect(applied).toEqual({ value: '{{row.name }}', cursor: 10 })
    })
})

describe('applyCompletion：桶候选（replaceLen/cursorBack）', () => {
    it('replaceLen 整段重写：调用插入覆盖「前缀 + 部分段」', () => {
        const value = '{{quantity}}'
        const fragment = fragmentOf(value)
        // 桶候选：替换域从锚位回退 8（'quantity' 段长）整段重写
        const applied = applyCompletion(value, fragment, 10, 'quantity', {
            segment: "date(quantity, 'Y-m-d')",
            replaceLen: 8,
        })
        expect(applied).toEqual({ value: "{{date(quantity, 'Y-m-d')}}", cursor: 25 })
    })

    it('cursorBack 光标回退：落引号内 format 参数占位', () => {
        const value = '{{}}'
        const fragment = fragmentOf(value)
        // 空片段桶候选：插入调用串后光标回退 11 落引号内（占位选中位）
        const applied = applyCompletion(value, fragment, 4, '', {
            segment: "date(row.x, 'Y-m-d')",
            cursorBack: 11,
        })
        // 光标 = 2 + 20 - 11 = 11（'Y-m-d' 前）
        expect(applied).toEqual({ value: "{{date(row.x, 'Y-m-d')}}", cursor: 11 })
    })

    it('cursorBack 大于段长：拒绝（越界防御）', () => {
        const value = '{{}}'
        const fragment = fragmentOf(value)
        expect(applyCompletion(value, fragment, 4, '', { segment: 'x', cursorBack: 2 })).toBeNull()
    })

    it('replaceLen 越出内容区起点：拒绝（expr 全量来自同一次刷新，漂移即越界）', () => {
        const value = '{{ab}}'
        const fragment = fragmentOf(value)
        // 锚位 6、内容起点 2；replaceLen 9 > 可回退长度 4 → 拒绝
        expect(applyCompletion(value, fragment, 6, 'ab', { segment: 'x', replaceLen: 9 })).toBeNull()
    })
})

describe('applyCompletion：open 片段（未闭合 {{）', () => {
    it('open 形态内容区到 end（无 −2 外壳尾），接受后仍开放', () => {
        const value = '前缀 {{row.na'
        const open = fragmentOf(value)
        expect(open.kind).toBe('open')
        // 光标 11 = 串尾（'前缀' 2 码元 + 空格 + '{{' + 'row.na'）；exprEnd 11，'na' 长度回退替换
        const applied = applyCompletion(value, open, 11, 'na', { segment: 'name' })
        expect(applied).toEqual({ value: '前缀 {{row.name', cursor: 13 })
    })
})
