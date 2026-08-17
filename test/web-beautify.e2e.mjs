// 网页美化编辑器 E2E:playwright-core 驱动系统 Edge(无需下载浏览器)。
// 用法: 先 npm run dev(5199 端口),再 node test/web-beautify.e2e.mjs
import { chromium } from 'playwright-core'

const BASE = process.env.BASE_URL || 'http://localhost:5199'
let passed = 0
let failed = 0
function ok(name, cond, extra) {
  if (cond) {
    passed++
    console.log('  ✅', name)
  } else {
    failed++
    console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra).slice(0, 200) : '')
  }
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

const COLOR_TESTS = {
  dark: (r, g, b) => r < 80 && g < 80 && b < 80,
  green: (r, g, b) => r === 5 && g === 150 && b === 105,
  white: (r, g, b) => r > 245 && g > 245 && b > 245,
}
const COLOR_TESTS_SRC = Object.fromEntries(Object.entries(COLOR_TESTS).map(([k, f]) => [k, f.toString()]))

async function countColor(canvas, key) {
  return canvas.evaluate(
    (c, arg) => {
      const t = new Function('return ' + arg.testsSrc[arg.key])()
      const ctx = c.getContext('2d')
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 0; i < d.length; i += 4) {
        if (t(d[i], d[i + 1], d[i + 2])) n++
      }
      return { n, w: c.width, h: c.height }
    },
    { key, testsSrc: COLOR_TESTS_SRC },
  )
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 160)))

  console.log('【W1 美化编辑器独立可用(直接访问)】')
  await page.goto(BASE + '/beautify', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=样式模板', { timeout: 10000 })
  await delay(1200)
  ok('直接访问渲染(无跳转回首页)', page.url().includes('/beautify'), page.url())

  const canvas = page.locator('#root canvas').first()
  ok('预览 canvas 已渲染', (await canvas.count()) === 1)
  const initial = await countColor(canvas, "dark")
  ok('默认黑码已绘制', initial.n > 5000, initial)

  console.log('【W2 模板 + 码点 + 定位框】')
  await page.getByRole('button', { name: '翠绿', exact: true }).click()
  await delay(900)
  const green = await countColor(canvas, "green")
  ok('套用翠绿后画布出现绿色码', green.n > 3000, green)

  await page.getByRole('button', { name: '圆点', exact: true }).click()
  await delay(900)
  const greenDots = await countColor(canvas, "green")
  ok('圆点码点重绘(绿色像素减少)', greenDots.n < green.n, { before: green.n, after: greenDots.n })

  console.log('【W3 Logo 图标 + 形状 + 文字码中】')
  await page.getByRole('button', { name: '📶', exact: true }).click()
  // Logo 形状行:与「上传 Logo 图片」同一行
  await page.locator('div.flex-wrap', { hasText: '上传 Logo 图片' }).getByRole('button', { name: '圆形', exact: true }).click()
  await delay(1000)
  const white = await countColor(canvas, "white")
  ok('emoji 图标圆形白底已绘制', white.n > 8000, white)

  await page.getByPlaceholder('如:扫码关注我们').fill('E2E巡检')
  await page.locator('div.flex-wrap', { hasText: '码下' }).getByRole('button', { name: '码中', exact: true }).click()
  await delay(1000)
  const band = await countColor(canvas, "green")
  ok('码中文字带重绘完成', band.n > 1000, band)

  console.log('【W4 完成带回生成器】')
  await page.getByRole('button', { name: /完成/ }).click()
  await page.waitForURL(BASE + '/', { timeout: 8000 })
  await delay(1500)
  ok('返回生成器首页', page.url() === BASE + '/', page.url())
  const toastOrSummary = await page.locator('text=已应用美化样式').count()
  const genCanvas = page.locator('main canvas').first()
  const genGreen = genCanvas
    ? await countColor(genCanvas, "green")
    : { n: 0 }
  ok('生成器预览同步为绿色样式', toastOrSummary + (genGreen.n > 3000 ? 1 : 0) >= 1, { toast: toastOrSummary, green: genGreen.n })

  console.log('【W5 生成器美化入口按钮存在】')
  ok('「进入美化编辑器」按钮', (await page.getByRole('button', { name: /进入美化编辑器/ }).count()) === 1)

  await browser.close()
  console.log('\n========================================')
  console.log(`Web 美化 E2E 结果: ${passed} 通过 / ${failed} 失败`)
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error('Web E2E 异常:', e.message)
  process.exit(1)
})
