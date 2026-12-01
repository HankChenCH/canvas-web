// @vitest-environment jsdom
/**
 * uploadFileFromDom 测试（react 镜像）：DOM File → 内核 UploadFile 最小形态
 * （name/mime/bytes）。期望值 = 已知字面量（'ab' 字节 97/98）。
 */
import { describe, expect, it } from 'vitest'

import { uploadFileFromDom } from '../../src/shared/uploadFile'

describe('uploadFileFromDom（DOM File → 上传文件描述）', () => {
    it('抽取 name/mime/bytes 最小形态', async () => {
        const file = new File(['ab'], '证书底图.png', { type: 'image/png' })
        const desc = await uploadFileFromDom(file)
        expect(desc.name).toBe('证书底图.png')
        expect(desc.mime).toBe('image/png')
        expect(Array.from(desc.bytes)).toEqual([97, 98])
    })

    it('无类型的 File：mime 为空串透传（mime 缺省语义归内核）', async () => {
        const file = new File(['x'], 'no-mime.bin')
        const desc = await uploadFileFromDom(file)
        expect(desc.mime).toBe('')
        expect(Array.from(desc.bytes)).toEqual([120])
    })
})
