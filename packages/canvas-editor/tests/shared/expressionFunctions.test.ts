import { describe, expect, it } from 'vitest'

import { EXPRESSION_FUNCTIONS, NUMBER_FUNCTION_SUGGESTIONS } from '../../src/shared/expressionFunctions'

/**
 * 内建函数建议表断言（spec 20261220-c9a6 FR-4 工单级：canvas-web 编辑器建议面七函数跟随）。
 *
 * 期望签名以 canvas-semantics 提案 004/005 文档签名面为独立来源（薄规格 expression.md
 * §8/§9 同文本）：join 3 参必填、count 1 参、upper/lower/trim 各 1 参、substr 2–3 参、
 * replace 3 参。名单面只喂补全建议——本表不参与校验/标红（未知函数不标红归
 * expressionCall 结构面测试看护），数字族分桶维持三函数（分桶路由不特化新族）。
 */

/** 提案文档签名面（004-fn-collection / 005-fn-string，独立期望来源） */
const PROPOSAL_SIGNATURES: Readonly<Record<string, string>> = {
    join: "join(数组路径, '属性名', '分隔符')",
    count: 'count(数组路径)',
    upper: 'upper(path)',
    lower: 'lower(path)',
    trim: 'trim(path)',
    substr: 'substr(path, start[, length])',
    replace: "replace(path, 'from', 'to')",
}

const NEW_FUNCTION_NAMES = ['join', 'count', 'upper', 'lower', 'trim', 'substr', 'replace'] as const

describe('EXPRESSION_FUNCTIONS（建议表七函数跟随）', () => {
    it('七函数在列（join/count/upper/lower/trim/substr/replace）', () => {
        const names = EXPRESSION_FUNCTIONS.map((fn) => fn.name)
        for (const name of NEW_FUNCTION_NAMES) {
            expect(names, `${name} 应在建议表`).toContain(name)
        }
    })

    for (const name of NEW_FUNCTION_NAMES) {
        it(`${name}：signature 与提案签名一致且 summary 非空`, () => {
            const meta = EXPRESSION_FUNCTIONS.find((fn) => fn.name === name)
            expect(meta, `${name} 应在建议表`).toBeDefined()
            expect(meta?.signature).toBe(PROPOSAL_SIGNATURES[name])
            expect(meta?.summary, `${name} summary 应非空`).toBeTruthy()
        })
    }

    it('join summary 与总览线框文案一致（对象数组取某列拼接）', () => {
        const join = EXPRESSION_FUNCTIONS.find((fn) => fn.name === 'join')
        expect(join?.summary).toBe('对象数组取某列拼接为带分隔符的单个字符串')
    })

    it('既有四函数原样保留（增量跟随不回改既有元数据）', () => {
        expect(EXPRESSION_FUNCTIONS.slice(0, 4)).toEqual([
            { name: 'date', signature: 'date(path[, format])', summary: '日期格式化（moment 风格 token，预设 date/datetime）' },
            { name: 'number', signature: 'number(path[, n])', summary: '千分位分组' },
            { name: 'fixed', signature: 'fixed(path[, n])', summary: '定点补零（缺省 2 位）' },
            { name: 'percent', signature: 'percent(path[, n])', summary: '百分比（乘 100）' },
        ])
    })
})

describe('NUMBER_FUNCTION_SUGGESTIONS（数字族桶不随表吸收新函数）', () => {
    it('数字族桶维持三函数（分桶路由不特化新族）', () => {
        expect(NUMBER_FUNCTION_SUGGESTIONS.map((fn) => fn.name)).toEqual(['number', 'fixed', 'percent'])
    })
})
