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

/** 主刻度读数 → 屏幕坐标（刻度线由 style left/top 定位在内容区坐标系上；取元素
 *  left/top 边缘 = 刻度线的场景位置本身——1px 线的几何中心会引入 +0.5px 屏幕
 *  偏差，在 fit 缩放下 ≈ +1.8 场景 px，绝对场景断言（吸附轴刻度值）会被污染） */
async function rulerTickPoint(page: Page, ruler: string, scene: number, axis: 'left' | 'top'): Promise<number> {
    const tick = page
        .locator(`${ruler} ${RULER_TICK}`)
        .filter({ has: page.getByText(String(scene), { exact: true }) })
    const box = await tick.first().boundingBox()
    if (!box) throw new Error(`场景 ${scene} 的标尺刻度拿不到屏幕位置`)
    return axis === 'left' ? box.x : box.y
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

// ---------------------------------------------------------------------------
// react 目验页冒烟（spec 20261201-359b FR-7/FR-1..4，工单 20261201-e11b）：
// react 页进三引擎冒烟层，旅程结构对齐上方 vue 旅程四步形态，另覆盖 round 1
// 受合成事件限制的菜单类交互与吸附中间态（Playwright 原生输入管线真实事件）。
//
// 契约同 vue 冒烟（seam 1 黑盒）：断言只经 data-* 目验钩子与 aria-label，不
// import 发布包内部模块；画布落点沿用标尺锚点法（上方 rulerTickPoint 系）。
// react 页差异面：无 vue 页工具栏——插入菜单面 = 面板＋「新增图层」菜单
// （data-add-menu 触发，菜单底座与 vue 工具栏插入菜单同一 DropdownMenu 契约：
// data-dropdown-menu / data-dropdown-item + aria-label）；撤销/重做在页头
// （data-undo / data-redo，与 vue 页同契约）。
// ---------------------------------------------------------------------------

const REACT_PAGE_URL = '/react.html'
const ADD_MENU_TRIGGER = '[data-add-menu]'
const ADD_MENU = '[data-dropdown-menu][aria-label="新增图层"]'
/** 文本层项：面板＋一级主体（点即武装画拉；▸ 预设二级在箭头钮，不在本项面）。
 *  data-add-layer 值 = 层型键（LayerType），与 vue 页 ADD_LAYER_MENU 同源 */
const ADD_MENU_TEXT_ITEM = `${ADD_MENU} [data-dropdown-item][data-add-layer="TextLayer"]`
const CONTEXT_MENU = '.cn-context-menu'
const ALIGN_FLOAT = '[data-align-float]'
const ALIGN_H_CENTER_KEY = '[data-align-h-center]'
const SELECTION_SEGMENT = '[data-selection]'
const GEOMETRY_SEGMENT = '[data-geometry]'
const SNAP_LINE = '[data-snap-line]'
const CANVAS_WIDTH_FIELD = 'input[aria-label="宽"]'

/** react 页菜单项场下限（面板＋ 5 项：文本/图片/二维码/表格/模板表，置灰项也
 *  渲染——门态只禁用不摘除，ADD_MENU 恒 5 项） */
const ADD_MENU_ITEM_COUNT_MIN = 5

/** 等初始 fit 落定（react 页 fit 延帧是页面契约——装配时布局未稳态，见
 *  reactPage handleReady 注释）：标尺出现空档区主刻度即视口已按最终画布尺寸
 *  fit。轮询到超时仍无 = fit 失效，如实报红。 */
async function waitReactFitSettled(page: Page): Promise<void> {
    await expect
        .poll(async () => {
            try {
                return (await rulerScenesInRange(page, TOP_RULER, SPOT_X_RANGE)).length
            } catch {
                return 0
            }
        })
        .toBeGreaterThan(0)
}

/** 打开 react 页编辑会话：画布挂载、demo 图层清单渲染（onReady 之后才有行），
 *  初始 fit 落定（此后标尺锚点读数才是稳态） */
async function openReactEditor(page: Page): Promise<void> {
    await page.goto(REACT_PAGE_URL, { waitUntil: 'domcontentloaded' })
    await expect(page.locator(`${CANVAS} canvas`).first()).toBeVisible()
    await expect(page.locator(LAYER_ROW).first()).toBeVisible()
    await waitReactFitSettled(page)
}

/** 场景区间内全部主刻度读数（升序）；空 = 布局漂移，如实报红（vue 页同纪律） */
async function rulerScenesInRange(page: Page, ruler: string, range: [number, number]): Promise<number[]> {
    const labels = await page
        .locator(`${ruler} ${RULER_TICK}`)
        .filter({ has: page.locator(RULER_TICK_LABEL) })
        .locator(RULER_TICK_LABEL)
        .allTextContents()
    const scenes = labels.map(Number).filter((scene) => scene >= range[0] && scene <= range[1]).sort((a, b) => a - b)
    if (scenes.length === 0) {
        throw new Error(
            `标尺在场景 ${range[0]}–${range[1]} 区间没有主刻度读数（可用：${labels.join(', ')}）——默认文档或布局漂移，冒烟锚点失配`,
        )
    }
    return scenes
}

/** 一对场景读数 → 标尺锚点屏幕坐标（交点即场景点，vue 页 rulerTickPoint 同缝） */
async function rulerSpot(page: Page, sceneX: number, sceneY: number): Promise<{ x: number; y: number }> {
    return {
        x: await rulerTickPoint(page, TOP_RULER, sceneX, 'left'),
        y: await rulerTickPoint(page, LEFT_RULER, sceneY, 'top'),
    }
}

/** react 页建层步：面板＋点文本层项武装画拉 → 标尺锚点点击落缺省尺寸（左上角
 *  对准点击点并自动选中、就地编辑）→ Esc 提交退出（选中保持） */
async function armTextAndClickSpot(page: Page, spot: { x: number; y: number }): Promise<void> {
    await page.locator(ADD_MENU_TRIGGER).click()
    await page.locator(ADD_MENU_TEXT_ITEM).click()
    await page.mouse.click(spot.x, spot.y)
    const editing = page.locator(EDITING_TEXTAREA)
    await expect(editing).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(editing).toBeHidden()
}

test.describe('react 页冒烟', () => {
    test('打开：画布可见、demo 图层行渲染、三面板挂载', async ({ page }) => {
        await openReactEditor(page)
        // 图层面板：树形大纲在场（demo 图层行由 openReactEditor 断言）
        await expect(page.locator('.cn-layers__tree')).toBeVisible()
        // 属性面板：未选中态即画布字段（宽输入框 = schema 驱动表单挂载证据）
        await expect(page.locator(CANVAS_WIDTH_FIELD)).toBeVisible()
        // 状态栏：aria 语义定位
        await expect(page.locator('[aria-label="编辑器状态栏"]')).toBeVisible()
    })

    test('编辑闭环：新建→拖动→面板改字号→撤销重做，可观察状态逐步正确', async ({ page }) => {
        await openReactEditor(page)
        const textRows = rootTextRowLocator(page)
        let fontSizeBefore = ''

        await test.step('新建文本图层：面板＋插入菜单武装画拉，画布点击落缺省尺寸并自动选中', async () => {
            const textRowsBefore = await textRows.count()
            expect(textRowsBefore).toBeGreaterThan(0)

            await page.locator(ADD_MENU_TRIGGER).click()
            await page.locator(ADD_MENU_TEXT_ITEM).click()
            const spot = await emptySpot(page)
            await page.mouse.click(spot.x, spot.y)

            // 抬手落库置顶并自动选中：清单多一行根文本层，选中行即新根文本层
            await expect(textRows).toHaveCount(textRowsBefore + 1)
            await expect(page.locator(LAYER_ROW_SELECTED)).toHaveCount(1)
            await expect(page.locator(LAYER_ROW_SELECTED).locator(LAYER_ROW_LABEL)).toHaveText(/^TextLayer \d+$/)
            // FR-3：状态栏选中路径读数随选中出现（未选中回落文案被替换）
            await expect(page.locator(SELECTION_SEGMENT)).toHaveText(/^图层 \d+$/)
        })

        await test.step('文本层画完进入就地编辑：输入文字后 Esc 提交退出', async () => {
            const editing = page.locator(EDITING_TEXTAREA)
            await expect(editing).toBeVisible()
            await editing.fill('e2e 冒烟文本')
            await page.keyboard.press('Escape')
            await expect(editing).toBeHidden()
        })

        await test.step('拖动图层：属性面板 X 读数随动，状态栏坐标读数随动', async () => {
            const xField = page.locator(X_FIELD)
            const xBeforeDrag = await xField.inputValue()
            const geometryBefore = await page.locator(GEOMETRY_SEGMENT).textContent()
            // 新建层左上角 = 建层点击点，层内一点 = 点击点右下少量像素
            const spot = await emptySpot(page)
            await page.mouse.move(spot.x + 6, spot.y + 6)
            await page.mouse.down()
            await page.mouse.move(spot.x + 6 + DRAG_DELTA.x, spot.y + 6 + DRAG_DELTA.y, { steps: 8 })
            await page.mouse.up()
            // X 是场景坐标读数（屏幕位移换算系数是内部 zoom），断言「位置变了」
            await expect(xField).not.toHaveValue(xBeforeDrag)
            // FR-4：坐标尺寸段与面板同源随动（x= 读数变化）
            const geometryAfter = await page.locator(GEOMETRY_SEGMENT).textContent()
            expect(geometryAfter).not.toBe(geometryBefore)
        })

        await test.step('属性面板改字号：输入 42，blur 收口一步历史并写回读数', async () => {
            const fontSizeField = page.locator(FONT_SIZE_FIELD)
            fontSizeBefore = await fontSizeField.inputValue()
            await fontSizeField.fill('42')
            // blur 收口（面板契约「change/blur 收口为一步历史」）；不用 Tab——Tab 是
            // 编辑器注册键（循环选层），输入框焦点内的 Tab 不移焦
            await fontSizeField.blur()
            // FR-2：值写回断言（输入框读数 = 提交文档值）
            await expect(fontSizeField).toHaveValue('42')
        })

        await test.step('撤销重做：字号回到改前值，重做恢复 42，状态栏选中保持', async () => {
            await page.locator(UNDO_BUTTON).click()
            await expect(page.locator(REDO_BUTTON)).toBeEnabled()
            // 撤销即文档真值回读（react NumberField 未聚焦时外部变更回同步草稿，
            // 与 vue 页「同选期不回同步需换选」行为分立，各按其契约断言）
            await expect(page.locator(FONT_SIZE_FIELD)).toHaveValue(fontSizeBefore)
            await page.locator(REDO_BUTTON).click()
            await expect(page.locator(FONT_SIZE_FIELD)).toHaveValue('42')
            // FR-4：undo/redo 全程选中保持（历史步不动 ui 选择）
            await expect(page.locator(SELECTION_SEGMENT)).toHaveText(/^图层 \d+$/)
        })
    })

    test('插入菜单：面板＋ 开合与项执行——真实点击武装落层', async ({ page }) => {
        await openReactEditor(page)
        const textRows = rootTextRowLocator(page)
        const textRowsBefore = await textRows.count()
        expect(textRowsBefore).toBeGreaterThan(0)
        const menu = page.locator(ADD_MENU)

        // 开：触发钮点开菜单，面板项在场
        await page.locator(ADD_MENU_TRIGGER).click()
        await expect(menu).toBeVisible()
        expect(await menu.locator('[data-dropdown-item]').count()).toBeGreaterThanOrEqual(ADD_MENU_ITEM_COUNT_MIN)

        // 合：Esc 收菜单（开合两态都经真实键面）
        await page.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)

        // 项执行：再开 → 点文本层项 → 菜单收 + 画布点击落层（武装语义证据闭环）
        await page.locator(ADD_MENU_TRIGGER).click()
        await expect(menu).toBeVisible()
        await page.locator(ADD_MENU_TEXT_ITEM).click()
        await expect(menu).toHaveCount(0)
        const spot = await emptySpot(page)
        await page.mouse.click(spot.x, spot.y)
        await expect(textRows).toHaveCount(textRowsBefore + 1)
        await expect(page.locator(LAYER_ROW_SELECTED)).toHaveCount(1)
        await expect(page.locator(LAYER_ROW_SELECTED).locator(LAYER_ROW_LABEL)).toHaveText(/^TextLayer \d+$/)
    })

    test('右键菜单：画布右键唤起与项执行——创建副本落一行新层', async ({ page }) => {
        await openReactEditor(page)
        const textRows = rootTextRowLocator(page)
        await armTextAndClickSpot(page, await emptySpot(page))
        const rowsAfterCreate = await textRows.count()
        expect(rowsAfterCreate).toBeGreaterThan(0)

        // 唤起：右键层内一点 = 选中并弹最小菜单（真实右键事件）
        const spot = await emptySpot(page)
        await page.mouse.click(spot.x + 6, spot.y + 6, { button: 'right' })
        const menu = page.locator(CONTEXT_MENU)
        await expect(menu).toBeVisible()
        for (const label of ['创建副本', '置顶', '置底', '删除']) {
            await expect(menu.getByText(label, { exact: true })).toBeVisible()
        }

        // 项执行：创建副本 = 深拷贝置顶偏移，清单多一行根文本层且恰一选中
        await menu.getByText('创建副本', { exact: true }).click()
        await expect(menu).toHaveCount(0)
        await expect(textRows).toHaveCount(rowsAfterCreate + 1)
        await expect(page.locator(LAYER_ROW_SELECTED)).toHaveCount(1)
    })

    test('吸附中间态：真实拖动途经吸附轴出对齐参考线，落点吸附到刻度', async ({ page }) => {
        await openReactEditor(page)
        // 供轴层 A 的左缘落在最远主刻度上（轴 = A 左缘），被拖层 B 起于近档主刻度
        // ——两层落点都是标尺 DOM 读数，期望独立于实现；右下角贴角 QR 的轴
        // （x≈2288/2360/2432）只在拖动途中被 B 扫过（瞬时回显），落点位置 B 三点
        // 对它的最近距离都超出吸附窗，不参与落点命中
        const xTicks = await rulerScenesInRange(page, TOP_RULER, [2100, 2800])
        const axisScene = xTicks[xTicks.length - 1] // A 左缘轴（最远刻度）
        const startScene = xTicks[0] // B 起点（近档刻度）
        if (axisScene === undefined || startScene === undefined) {
            throw new Error(
                `场景 2100–2800 区间主刻度不足两个（${xTicks.join(', ')}）——吸附锚点需要相异双刻度`,
            )
        }
        const spotY = await rulerSceneInRange(page, LEFT_RULER, [400, 500]) // 同一 y 带（无水平轴位移）

        await armTextAndClickSpot(page, await rulerSpot(page, axisScene, spotY)) // A：供轴层（选中态）
        // 轴真值 = A 左缘的 X 读数。指针/包围盒坐标被引擎量化（chromium 1/64 CSS
        // px、firefox 整数化 ≈0.7 CSS px），场景误差 ≈0.06–2.5——层 x 是刻度读数
        // 的量化近似的全精度原值，与刻度档距（250）相比仍是同一位点；后续以它为
        // 吸附期望（吸附写的就是这个值，断言不受量化影响）
        const axisX = await page.locator(X_FIELD).inputValue()
        expect(Math.abs(Number(axisX) - axisScene)).toBeLessThanOrEqual(3)

        await armTextAndClickSpot(page, await rulerSpot(page, startScene, spotY)) // B：被拖层（选中态）

        // 真实拖动 B 右移：grab 内点偏移与终点偏移同为 6 屏幕像素，位移 = 刻度间
        // 屏幕距离 → B 左缘压上 A 左缘轴（吸附窗内命中）
        const grab = await rulerSpot(page, startScene, spotY)
        const axisScreenX = await rulerTickPoint(page, TOP_RULER, axisScene, 'left')
        await page.mouse.move(grab.x + 6, grab.y + 6)
        await page.mouse.down()
        await page.mouse.move(axisScreenX + 6, grab.y + 6, { steps: 14 })

        // 中间态：命中轴的对齐参考线在场（按住不放断言）；轴读数 = A 左缘
        // （data-snap-position 经 formatPosition 两位小数舍入，与轴真值差 ≤0.01）
        const snapLine = page.locator(`${SNAP_LINE}[data-snap-orientation="vertical"]`)
        await expect(snapLine).toBeVisible()
        expect(Math.abs(Number(await snapLine.getAttribute('data-snap-position')) - Number(axisX))).toBeLessThanOrEqual(0.01)
        await page.mouse.up()

        // 落点吸附：吸附把 B 左缘精确写到轴上（B.x == A.x 全精度浮点），X 读数与
        // 轴真值字符串级全等——未吸附时 B 停在指针停点，与轴差整档刻度，必红
        await expect(page.locator(X_FIELD)).toHaveValue(axisX)
    })

    test('对齐浮条：选中即可用，真实点击水平居中落画布中轴', async ({ page }) => {
        await openReactEditor(page)
        const floatBar = page.locator(ALIGN_FLOAT)
        // 未选中：浮条常显但整条置灰（aria-disabled）；选中（出层）后浮条可用
        await expect(floatBar).toHaveAttribute('aria-disabled', 'true')

        // 对齐目标 = 画布水平中轴：宽从画布属性面板读（未选中态字段，选中前取值）
        const canvasWidth = Number(await page.locator(CANVAS_WIDTH_FIELD).inputValue())
        expect(canvasWidth).toBeGreaterThan(0)

        await armTextAndClickSpot(page, await emptySpot(page))
        await expect(floatBar).not.toHaveAttribute('aria-disabled')

        // 解析盒宽从状态栏坐标尺寸段读（x=… y=… · 宽×高 · …锚），期望独立于实现
        const geometry = await page.locator(GEOMETRY_SEGMENT).textContent()
        const boxWidth = Number(geometry?.match(/· (\d+)×/)?.[1])
        expect(boxWidth).toBeGreaterThan(0)

        // 项执行：水平居中 = 盒中心落画布中轴（x = 画布宽/2 − 盒宽/2）
        await page.locator(ALIGN_H_CENTER_KEY).click()
        const expectedX = canvasWidth / 2 - boxWidth / 2
        await expect(page.locator(X_FIELD)).toHaveValue(String(expectedX))
    })
})

// ---------------------------------------------------------------------------
// 查找期对齐浮条让位（spec 20261231-b004 FR-3，场景 S3）：查找会话打开时宿主
// 定位壳把对齐浮条下移到查找条下方不叠放，关闭回原位。断言 = 宿主页 boundingBox
// 相对几何（壳位移是宿主行为，包组件零改动）；vue / react 两宿主页都接线，两页
// 同测。⌘F 开条 → 量几何 → ✕ 关 → 回位，全程只经既有 data-* 钩子。
// ---------------------------------------------------------------------------

const FIND_BAR = '[data-find-bar]'
/** 让位间距常量（宿主壳实现的 8px）± 亚像素容差带 */
const YIELD_GAP_RANGE: [number, number] = [7.5, 8.5]

async function alignFloatYieldsToFindBar(page: Page, url: string): Promise<void> {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await expect(page.locator(`${CANVAS} canvas`).first()).toBeVisible()
    const floatBar = page.locator(ALIGN_FLOAT)
    await expect(floatBar).toBeVisible()

    // 开前原位（顶部居中宿主壳）
    const floatBefore = await floatBar.boundingBox()
    expect(floatBefore).not.toBeNull()

    await page.keyboard.press('ControlOrMeta+f')
    const bar = page.locator(FIND_BAR)
    await expect(bar).toBeVisible()

    // 让位：浮条顶边落在查找条下缘之下不叠放，间距在让位带内（8px + 容差）。
    // 壳位移写在订阅通知后的下一帧，先轮询到落定再取单次读数断上限
    const gapOf = async (): Promise<number> => {
        const barBox = await bar.boundingBox()
        const floatBox = await floatBar.boundingBox()
        if (barBox === null || floatBox === null) return Number.NEGATIVE_INFINITY
        return floatBox.y - (barBox.y + barBox.height)
    }
    await expect.poll(gapOf).toBeGreaterThanOrEqual(YIELD_GAP_RANGE[0])
    expect(await gapOf()).toBeLessThanOrEqual(YIELD_GAP_RANGE[1])

    // 回位：Esc 关闭会话（条开即聚焦查询框，输入内 Esc = 本组件键面直关——
    // 两包同契约），壳回开前原位（亚像素内相等）。不走 ✕ 钮：react 页查找条
    // 钮面点按被宿主原生监听先收（合成 stop 拦不住，既有已知缺陷，不在本票面）
    await page.keyboard.press('Escape')
    await expect(bar).toHaveCount(0)
    const floatAfter = await floatBar.boundingBox()
    expect(floatAfter).not.toBeNull()
    expect(Math.abs(floatAfter!.y - floatBefore!.y)).toBeLessThanOrEqual(0.5)
}

test('查找期对齐浮条让位：vue 页宿主壳下移到查找条下方，关闭回原位', async ({ page }) => {
    await alignFloatYieldsToFindBar(page, '/')
})

test('查找期对齐浮条让位：react 页宿主壳下移到查找条下方，关闭回原位', async ({ page }) => {
    await alignFloatYieldsToFindBar(page, REACT_PAGE_URL)
})

// ---------------------------------------------------------------------------
// 窄视口查找条几何（spec 20261231-b004 FR-2，场景 S2）：真实浏览器布局下查找
// 条所在视口窄于条自然宽时，条整体收进视口、两端钮完整可见（宿主 overflow 不
// 再裁切）。两页定位契约不同：vue 页查找条挂 CanvasSurface 内（定位上下文 =
// 画布区），960px 视口使画布区落在「窄于条自然宽、宽于条最小内容宽」工作带
// （更窄则输入框 64px 下限 + 钮不收缩的内容放不下，属换行堆叠被否决后的边界
// 外态）；react 目验页查找条宿主为页级覆盖层（定位上下文 = 页视口），640px
// 即窄于条自然宽触发钳制。vue 页 ✕ 真实点击关条证可点；react 页钮面点按被
// 宿主原生监听先收为既有已知缺陷（不在本票面），几何可见性同量断言。
// ---------------------------------------------------------------------------

const CANVAS_AREA = '.canvas-area'

async function findBarFitsNarrowViewport(page: Page, url: string): Promise<void> {
    const isVuePage = url === '/'
    // 1040 = 画布区 ≈ 500px：高于条最小内容宽（钳制可完整收纳）、低于条自然宽
    //（钳制真实生效）；更窄的画布区放不下 64px 下限输入框 + 不收缩钮的内容，
    // 属换行堆叠被否决后的边界外态
    await page.setViewportSize({ width: isVuePage ? 1040 : 640, height: 800 })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await expect(page.locator(`${CANVAS} canvas`).first()).toBeVisible()
    const bar = page.locator(FIND_BAR)
    await page.keyboard.press('ControlOrMeta+f')
    await expect(bar).toBeVisible()

    // 可见域 = 条的定位上下文（vue 画布区 / react 页视口）
    const vp = page.viewportSize()!
    const visible = isVuePage
        ? await page.locator(CANVAS_AREA).boundingBox()
        : { x: 0, width: vp.width }
    expect(visible).not.toBeNull()
    const barBox = await bar.boundingBox()
    expect(barBox).not.toBeNull()
    // 条整体在所在视口内（FR-2 修复目的：两端不再被宿主 overflow 裁切）
    expect(barBox!.x).toBeGreaterThanOrEqual(visible!.x)
    expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(visible!.x + visible!.width)

    // 条两端最外侧钮完整在所在视口内
    for (const hook of ['find-close', 'find-next']) {
        const btnBox = await page.locator(`[data-${hook}]`).boundingBox()
        expect(btnBox, hook).not.toBeNull()
        expect(btnBox!.x).toBeGreaterThanOrEqual(visible!.x)
        expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(visible!.x + visible!.width)
    }

    // 可点实证（vue 页）：✕ 点击关条摘除
    if (isVuePage) {
        await page.locator('[data-find-close]').click()
        await expect(bar).toHaveCount(0)
    }
}

test('窄视口下查找条整体收进画布视口、两端钮完整可见，✕ 可点关条：vue 页', async ({ page }) => {
    await findBarFitsNarrowViewport(page, '/')
})

test('窄视口下查找条整体收进画布视口、两端钮完整可见：react 页', async ({ page }) => {
    await findBarFitsNarrowViewport(page, REACT_PAGE_URL)
})
