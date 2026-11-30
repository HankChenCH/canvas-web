import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * playground 冒烟套件（spec 20261130-42ff FR-2 场景 1）：关键旅程 = 新建文本图层
 * → 拖动 → 属性面板改字号 → 撤销。四交互是同一条旅程上的顺序步骤（同一图层的
 * 生命周期），按 test.step 分步命名——失败报告直接指认卡在哪一步。
 *
 * 断言纪律（seam 1 黑盒）：只打在页面可观察面上——图层面板行、选中态、属性面板
 * 输入值，全部经仓库既有的 data-* 目验钩子与 aria-label 语义定位，不 import 任何
 * 发布包内部模块。
 *
 * 画布落点（FR-2 唯一的坐标问题）：打开即 demo graph + fitToSurface，zoom 是实现
 * 内部值、DOM 读不到。锚点用标尺——Ruler 主刻度 DOM 自带场景读数与精确屏幕位置
 * （position = (scene−origin)×zoom，挂载契约条外缘贴内容区），标尺把「场景坐标 →
 * 屏幕坐标」这一实现内部映射变成了页面可观察事实。测试取右下空白场景区（x≥2100
 * 避开全部 demo 内容与右下角 QR，y∈[950,1350]）内实际存在的主刻度对，落点即场景
 * (tickX, tickY)，任何 zoom/布局下都落在同一场景点。
 */

const CANVAS = '.cn-surface'
const INSERT_MENU_TRIGGER = '[data-insert-menu] [data-dropdown-trigger]'
const INSERT_MENU = '[data-dropdown-menu][aria-label="＋插入"]'
const LAYER_ROW = '.cn-layers__row'
const LAYER_ROW_SELECTED = `${LAYER_ROW}.cn-layers__row--selected`
const LAYER_ROW_LABEL = '.cn-layers__label'
/** 根层文本层行：正则打在 label span 上——行本身还含 ✕ 钮等兄弟文本，不能整行匹配 */
function rootTextRowLocator(page: Page): Locator {
    return page.locator(LAYER_ROW).filter({ has: page.locator(LAYER_ROW_LABEL, { hasText: /^TextLayer \d+$/ }) })
}
const EDITING_TEXTAREA = '.cn-text-overlay__textarea'
const X_FIELD = 'input[aria-label="X"]'
const FONT_SIZE_FIELD = 'input[aria-label="字号"]'
const UNDO_BUTTON = '[data-undo]'
const REDO_BUTTON = '[data-redo]'
const TOP_RULER = '[aria-label="水平标尺"]'
const LEFT_RULER = '[aria-label="垂直标尺"]'
const RULER_TICK = '.cn-ruler__tick'
const RULER_TICK_LABEL = '.cn-ruler__label'

/** 空白落点的场景区间：x≥2100 无任何 demo 内容；y∈[950,1350] 避开底部表格群 */
const SPOT_X_RANGE: [number, number] = [2100, 2300]
const SPOT_Y_RANGE: [number, number] = [950, 1350]

/** 拖动位移（屏幕 px）：素数组合避开画布中轴与其他图层缘的吸附轴 */
const DRAG_DELTA = { x: 61, y: -43 }

/** 打开编辑器会话：画布挂载、demo 图层清单渲染（onReady 之后才有行） */
async function openEditor(page: Page): Promise<void> {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator(`${CANVAS} canvas`).first()).toBeVisible()
    await expect(page.locator(LAYER_ROW).first()).toBeVisible()
}

/** 指定场景区间内实际存在的最大主刻度读数；一个都没有 = 布局漂移，如实报红 */
async function rulerSceneInRange(page: Page, ruler: string, range: [number, number]): Promise<number> {
    const labels = await page
        .locator(`${ruler} ${RULER_TICK}`)
        .filter({ has: page.locator(RULER_TICK_LABEL) })
        .locator(RULER_TICK_LABEL)
        .allTextContents()
    const scenes = labels.map(Number).filter((scene) => scene >= range[0] && scene <= range[1])
    if (scenes.length === 0) {
        throw new Error(
            `标尺在场景 ${range[0]}–${range[1]} 区间没有主刻度读数（可用：${labels.join(', ')}）——默认文档或布局漂移，冒烟锚点失配`,
        )
    }
    return Math.max(...scenes)
}

/** 主刻度读数 → 屏幕坐标（刻度线由 style left/top 定位在内容区坐标系上） */
async function rulerTickPoint(page: Page, ruler: string, scene: number, axis: 'left' | 'top'): Promise<number> {
    const tick = page
        .locator(`${ruler} ${RULER_TICK}`)
        .filter({ has: page.getByText(String(scene), { exact: true }) })
    const box = await tick.first().boundingBox()
    if (!box) throw new Error(`场景 ${scene} 的标尺刻度拿不到屏幕位置`)
    return axis === 'left' ? box.x + box.width / 2 : box.y + box.height / 2
}

/** 画布空白落点（屏幕坐标）：场景区间内一对主刻度的交点 */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
    const sceneX = await rulerSceneInRange(page, TOP_RULER, SPOT_X_RANGE)
    const sceneY = await rulerSceneInRange(page, LEFT_RULER, SPOT_Y_RANGE)
    return {
        x: await rulerTickPoint(page, TOP_RULER, sceneX, 'left'),
        y: await rulerTickPoint(page, LEFT_RULER, sceneY, 'top'),
    }
}

test('冒烟：新建文本图层→拖动→属性面板改字号→撤销，可观察状态逐步正确', async ({ page }) => {
    await openEditor(page)
    let fontSizeBefore = ''

    await test.step('新建文本图层：插入▾ 武装画拉，画布点击落缺省尺寸并自动选中', async () => {
        const textRows = rootTextRowLocator(page)
        const textRowsBefore = await textRows.count()
        expect(textRowsBefore).toBeGreaterThan(0)

        await page.locator(INSERT_MENU_TRIGGER).click()
        await page.locator(`${INSERT_MENU} [data-dropdown-item]`).filter({ hasText: '文本层' }).click()
        const spot = await emptySpot(page)
        await page.mouse.click(spot.x, spot.y)

        // 抬手落库置顶并自动选中：清单多一行根文本层，选中行即新根文本层
        await expect(textRows).toHaveCount(textRowsBefore + 1)
        await expect(page.locator(LAYER_ROW_SELECTED)).toHaveCount(1)
        await expect(page.locator(LAYER_ROW_SELECTED).locator(LAYER_ROW_LABEL)).toHaveText(/^TextLayer \d+$/)
    })

    await test.step('文本层画完进入就地编辑：输入文字后 Esc 提交退出', async () => {
        const editing = page.locator(EDITING_TEXTAREA)
        await expect(editing).toBeVisible()
        await editing.fill('e2e 冒烟文本')
        await page.keyboard.press('Escape')
        await expect(editing).toBeHidden()
    })

    await test.step('拖动图层：属性面板 X 读数随动', async () => {
        const xField = page.locator(X_FIELD)
        const xBeforeDrag = await xField.inputValue()
        // 新建层左上角 = 建层点击点，层内一点 = 点击点右下少量像素
        const spot = await emptySpot(page)
        await page.mouse.move(spot.x + 6, spot.y + 6)
        await page.mouse.down()
        await page.mouse.move(spot.x + 6 + DRAG_DELTA.x, spot.y + 6 + DRAG_DELTA.y, { steps: 8 })
        await page.mouse.up()
        // X 是场景坐标读数（屏幕位移换算系数是内部 zoom），断言「位置变了」
        await expect(xField).not.toHaveValue(xBeforeDrag)
    })

    await test.step('属性面板改字号：输入 42，blur 收口一步历史', async () => {
        const fontSizeField = page.locator(FONT_SIZE_FIELD)
        fontSizeBefore = await fontSizeField.inputValue()
        await fontSizeField.fill('42')
        // blur 收口（面板契约「change/blur 收口为一步历史」）；不用 Tab——Tab 是
        // 编辑器注册键（循环选层），输入框焦点内的 Tab 不移焦
        await fontSizeField.blur()
        await expect(fontSizeField).toHaveValue('42')
    })

    await test.step('撤销：字号回到改前值，重做恢复可用', async () => {
        await page.locator(UNDO_BUTTON).click()
        await expect(page.locator(REDO_BUTTON)).toBeEnabled()
        // 字号文档值经重新选中读取：NumberField 草稿在同选期不回同步外部变更
        // （canvas-editor-vue 既有组件行为，本票只观察不修）——换选垫底层再
        // 选回新建层，字段即文档真值
        await page.locator(LAYER_ROW).last().click()
        await page.locator(LAYER_ROW).first().click()
        await expect(page.locator(FONT_SIZE_FIELD)).toHaveValue(fontSizeBefore)
    })
})
