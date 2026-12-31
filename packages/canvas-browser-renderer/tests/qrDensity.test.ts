import { describe, expect, it } from 'vitest'

import { QR_SCAN_MIN_PX_PER_MODULE, assessQrScanDensity } from '../src/qrDensity'

/**
 * 期望值全部来自手算算例，模块数为 QR 规范常量（qr.test.ts 同款 oracle，
 * 库无关）：'A' 1 字节 @ ECC H → version 1 = 21×21 模块；
 * 'https://example.com/join' 23 字节 @ ECC H → version 3 = 29×29 模块。
 */
describe('QR 可扫密度评估：每模块屏幕像素换算、阈值判定、建议盒尺寸反推', () => {
    it('阈值常量契约：2 屏幕像素/模块（经验下限，来源见 qrDensity 头注）', () => {
        expect(QR_SCAN_MIN_PX_PER_MODULE).toBe(2)
    })

    it('恰在阈值：21 模块配 42px 屏盒 → 每模块 2px，不低于阈值（=阈值视为可扫）', () => {
        expect(assessQrScanDensity('A', 42, 1)).toEqual({
            moduleCount: 21,
            perModulePx: 2,
            belowScanThreshold: false,
            suggestedMinBoxPx: 42,
            suggestedMinBoxDocPx: 42,
        })
    })

    it('低于阈值：21 模块配 21px 屏盒 → 每模块 1px，判不可扫并反推建议盒宽 42', () => {
        expect(assessQrScanDensity('A', 21, 1)).toEqual({
            moduleCount: 21,
            perModulePx: 1,
            belowScanThreshold: true,
            suggestedMinBoxPx: 42,
            suggestedMinBoxDocPx: 42,
        })
    })

    it('缩放换算：21 模块配 30 文档盒 @ zoom 0.5 → 屏幕 15px，每模块 ≈ 0.71px', () => {
        const density = assessQrScanDensity('A', 30, 0.5)
        expect(density.perModulePx).toBeCloseTo(15 / 21, 10)
        expect(density.belowScanThreshold).toBe(true)
        // 建议值两域同给：屏 42px；文档域反推 42 / 0.5 = 84
        expect(density.suggestedMinBoxPx).toBe(42)
        expect(density.suggestedMinBoxDocPx).toBe(84)
    })

    it('长内容：29 模块配 40px 屏盒 → 每模块 ≈ 1.38px 不可扫，建议盒宽 58', () => {
        const density = assessQrScanDensity('https://example.com/join', 40, 1)
        expect(density.moduleCount).toBe(29)
        expect(density.perModulePx).toBeCloseTo(40 / 29, 10)
        expect(density.belowScanThreshold).toBe(true)
        expect(density.suggestedMinBoxPx).toBe(58)
        expect(density.suggestedMinBoxDocPx).toBe(58)
    })

    it('文档域建议值向上取整：29 模块 @ zoom 0.7 → 建议 58 / 0.7 = 82.86 → 83', () => {
        const density = assessQrScanDensity('https://example.com/join', 40, 0.7)
        expect(density.belowScanThreshold).toBe(true)
        expect(density.suggestedMinBoxPx).toBe(58)
        expect(density.suggestedMinBoxDocPx).toBe(83)
    })

    it('阈值注入面：阈值降为 1px/模块时 21px 屏盒可扫，建议盒宽反推为 21', () => {
        const density = assessQrScanDensity('A', 21, 1, 1)
        expect(density.perModulePx).toBe(1)
        expect(density.belowScanThreshold).toBe(false)
        expect(density.suggestedMinBoxPx).toBe(21)
        expect(density.suggestedMinBoxDocPx).toBe(21)
    })

    it('空内容无码可评：显式报错（不产假评估）', () => {
        expect(() => assessQrScanDensity('', 42, 1)).toThrow()
    })
})
