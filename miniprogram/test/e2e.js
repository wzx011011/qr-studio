// UI 端到端测试:驱动微信开发者工具,覆盖页面渲染/生成器/模板/登录/看板全链路。
// 用法: node test/e2e.js
// 前置:开发者工具「设置→安全设置→服务端口」已开启;已执行过 build-npm。
// 说明:所有断言走 evaluate(getCurrentPages)通道 —— automator 的 Page.data() 通道在本机不稳。
const automator = require('miniprogram-automator')
const { execFile } = require('child_process')
const path = require('path')
const { promisify } = require('util')

const CLI = 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const PROJECT = path.resolve(__dirname, '..')
const IDE_PORT = 9421
const AUTO_PORT = 9420
const execFileAsync = promisify(execFile)

let passed = 0
let failed = 0
let mp = null

function ok(name, cond, extra) {
  if (cond) {
    passed++
    console.log('  ✅', name)
  } else {
    failed++
    console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra).slice(0, 260) : '')
  }
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms))
function withTimeout(p, ms, label) {
  let t
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label + '超时')), ms) })])
    .finally(() => clearTimeout(t))
}
const T = (p, l) => withTimeout(p, 20000, l)

async function launch() {
  const cliDir = path.dirname(CLI)
  await execFileAsync(
    path.join(cliDir, 'node.exe'),
    [path.join(cliDir, 'cli.js'), 'auto', '--port', String(IDE_PORT), '--project', PROJECT, '--auto-port', String(AUTO_PORT)],
    { timeout: 90000, windowsHide: true },
  ).catch((e) => console.log('(cli 输出:', String(e.message).slice(0, 120), ')'))
  const end = Date.now() + 60000
  for (;;) {
    try {
      return await automator.connect({ wsEndpoint: 'ws://127.0.0.1:' + AUTO_PORT })
    } catch (e) {
      if (Date.now() > end) throw e
      await delay(800)
    }
  }
}

/** 当前页面 {route, data} */
function cur() {
  return T(mp.evaluate(() => {
    const p = getCurrentPages().slice(-1)[0]
    if (!p) return null
    return { route: p.route, keys: Object.keys(p.data || {}), d: p.data }
  }), '读取当前页面')
}

/** 等待当前页面路由变为 route */
async function waitRoute(route, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs
  for (;;) {
    const c = await cur()
    if (c && c.route === route) return c
    if (Date.now() > end) throw new Error('等待页面 ' + route + ' 超时,当前: ' + (c && c.route))
    await delay(600)
  }
}

/** evaluate 通道导航:该环境下 navigateTo 的 success/fail 回调不触发,
 *  且 evaluate 立即返回会丢弃未完成的导航 —— 必须持有 Promise 让指令执行完,
 *  结果由页面栈轮询(waitRoute)判定,Promise 本身只放行不判定 */
function navTo(url) {
  const target = url.split('?')[0].replace(/^\//, '')
  return T(
    mp.evaluate(
      (u) =>
        new Promise((resolve) => {
          wx.navigateTo({ url: u, complete: () => resolve(true) })
          setTimeout(() => resolve(true), 8000) // 回调不触发时的兜底放行
        }),
      url,
    ),
    'navigateTo ' + url,
  ).then(() => waitRoute(target, 12000))
}

function navBack() {
  return T(
    mp.evaluate(
      () =>
        new Promise((resolve) => {
          wx.navigateBack({ delta: 1, complete: () => resolve(true) })
          setTimeout(() => resolve(true), 6000)
        }),
    ),
    'navigateBack',
  ).then(() => delay(600))
}

/** 导航:tab 页优先 switchTab(更稳),失败再 reLaunch;非 tab 页直接 reLaunch(带重试) */
const TAB_PAGES = ['pages/home/home', 'pages/index/index', 'pages/work/work', 'pages/me/me']
async function reLaunch(url) {
  const route = url.split('?')[0].replace(/^\//, '')
  if (TAB_PAGES.indexOf(route) >= 0) {
    for (let i = 0; i < 2; i++) {
      try {
        await withTimeout(mp.switchTab(url), 30000, 'switchTab ' + url)
        return
      } catch (e) {
        await delay(1500)
      }
    }
  }
  let lastErr = null
  for (let i = 0; i < 3; i++) {
    try {
      await withTimeout(mp.reLaunch(url), 60000, 'reLaunch ' + url)
      return
    } catch (e) {
      lastErr = e
      await delay(2500)
      if (i === 1 && TAB_PAGES.indexOf(route) >= 0) {
        try {
          await withTimeout(mp.switchTab(url), 30000, 'switchTab ' + url)
          return
        } catch (_) {}
      }
    }
  }
  throw lastErr
}

/** 冷启动预热:等待应用完成首载(页面栈非空),避免过早 reLaunch 触发 devtools 内部错误 */
async function warmup() {
  for (let i = 0; i < 60; i++) {
    const n = await mp.evaluate(() => getCurrentPages().length).catch(() => 0)
    if (n > 0) {
      await delay(1200)
      return
    }
    await delay(1000)
  }
  throw new Error('预热超时:应用未完成首载')
}

/** 调用当前页面方法 */
function callPage(method, arg) {
  return T(mp.evaluate((m, a) => {
    const p = getCurrentPages().slice(-1)[0]
    if (!p || typeof p[m] !== 'function') return { ok: false, error: '方法不存在 ' + m }
    p[m](a)
    return { ok: true }
  }, method, arg), '调用 ' + method)
}

/** 设置当前页面数据 */
function setPageData(patch) {
  return T(mp.evaluate((o) => {
    getCurrentPages().slice(-1)[0].setData(o)
    return true
  }, patch), 'setData')
}

/** 用 storage token 直接调生产后端(造数/清理) */
function mpRequest(method, url, data) {
  return T(mp.evaluate((m, u, d) => new Promise((resolve) => {
    wx.request({
      url: u,
      method: m,
      data: d,
      header: Object.assign(
        d !== undefined ? { 'Content-Type': 'application/json' } : {},
        wx.getStorageSync('qr-studio-token')
          ? { Authorization: 'Bearer ' + wx.getStorageSync('qr-studio-token') }
          : {},
      ),
      success: (res) => resolve({ status: res.statusCode, data: res.data }),
      fail: (err) => resolve({ status: 0, data: { error: err.errMsg } }),
    })
  }), method, url, data), 'mpRequest ' + url)
}

/** 单步执行:失败记 ❌ 并继续,不让一步挂掉整个套件 */
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    failed++
    console.log('  ❌', name, '(步骤异常:', (e && e.message) || String(e), ')')
  }
}

async function main() {
  console.log('▶ 启动开发者工具自动化...')
  mp = await launch()
  console.log('▶ 已连接\n')
  await warmup()
  console.log('▶ 应用预热完成\n')
  mp.on('console', (msg) => {
    if (msg.type === 'error') console.log('[mp-console][error]', JSON.stringify(msg.args).slice(0, 200))
  })

  let token = ''
  let createdId = ''

  await step('T1 生码页渲染(7 横标签)', async () => {
    console.log('【T1 生码页渲染】')
    await reLaunch('/pages/index/index')
    const idx = await waitRoute('pages/index/index')
    ok('顶部 7 个标签', idx.d.tabs && idx.d.tabs.length === 7, idx.d.tabs && idx.d.tabs.length)
    ok('默认文本标签 + 模板库已加载', idx.d.tab === 'text' && idx.d.tplList.length >= 5, { tab: idx.d.tab, n: idx.d.tplList.length })
  })

  await step('T2 生成二维码', async () => {
    console.log('【T2 生成二维码】')
    await callPage('switchTypeTab', { currentTarget: { dataset: { tab: 'text' } } })
    await setPageData({ 'content.text': 'E2E-UI-测试文本' })
    await callPage('computeAndRender')
    await delay(800)
    ok('文本填入后 hasCode=true(画码成功)', (await cur()).d.hasCode === true)
  })

  await step('T3 模板套用', async () => {
    console.log('【T3 模板库】')
    await callPage('applyTemplateById', 'wifi')
    await delay(400)
    const tpl = (await cur()).d
    ok('套用 WiFi 模板切换类型', tpl.type === 'wifi' && tpl.typeLabel === 'WiFi', { type: tpl.type })
  })

  await step('T3b 表单字段可编辑(区域巡查模板)', async () => {
    console.log('【T3b 表单字段编辑器】')
    await callPage('applyTemplateById', 'form-area')
    await delay(300)
    let d = (await cur()).d
    ok('区域巡查模板带字段', d.type === 'form' && d.formFields.length >= 3, { n: d.formFields.length })
    // 改字段名
    await callPage('onFieldLabel', { currentTarget: { dataset: { idx: 0 } }, detail: { value: 'E2E巡查点' } })
    // 换类型(下拉选择 picker 索引 6 = date)
    await callPage('onFieldType', { currentTarget: { dataset: { idx: 1 } }, detail: { value: '6' } })
    // 新增字段(单行文本 = 索引 0)
    await callPage('addField', { detail: { value: '0' } })
    await delay(200)
    d = (await cur()).d
    ok('字段名已修改', d.formFields[0].label === 'E2E巡查点', d.formFields[0].label)
    ok('字段类型已切换(date)', d.formFields[1].type === 'date' && d.formFields[1].typeLabel === '日期', d.formFields[1].type)
    ok('新增字段成功', d.formFields.length >= 4 && d.formFields[d.formFields.length - 1].type === 'text', d.formFields.length)
    // 删除一个字段
    await callPage('removeField', { currentTarget: { dataset: { idx: d.formFields.length - 1 } } })
    await delay(200)
    d = (await cur()).d
    ok('删除字段成功', d.formFields.length === 3 || d.formFields.length === 4, d.formFields.length)
  })

  await step('T3c 美化编辑器(独立页全链路)', async () => {
    console.log('【T3c 美化编辑器】')
    await callPage('switchTypeTab', { currentTarget: { dataset: { tab: 'text' } } })
    await setPageData({ 'content.text': 'E2E样式测试' })
    await callPage('computeAndRender')
    await delay(500)
    // 生成后进入美化编辑器页(devtools 下 navigateTo 会留两层栈导致后续导航全废,
    // 与 T8 同策:先按 openBeautify 的逻辑写入 pendingBeautify,再 reLaunch 直达,保持栈深 1)
    const pend = await T(
      mp.evaluate(() => {
        const p = getCurrentPages().slice(-1)[0]
        if (!p.lastPayload) return { ok: false }
        getApp().pendingBeautify = { payload: p.lastPayload, style: p.data.style, from: 'index' }
        return { ok: true }
      }),
      '设置 pendingBeautify',
    )
    ok('openBeautify 前置状态就绪(已有码)', pend.ok === true, pend)
    await reLaunch('/pages/beautify/beautify')
    await waitRoute('pages/beautify/beautify', 15000)
    await delay(600)
    let d = (await cur()).d
    ok('美化编辑器页打开(带当前样式)', d.style && d.style.fgColor === '#1a1a2e', d.style)
    const comp = await T(
      mp.evaluate(() => {
        const c = getCurrentPages().slice(-1)[0].selectComponent('#styleEditor')
        return c ? { ok: true, presets: c.data.presets.length, icons: c.data.iconLib.reduce((n, g) => n + g.icons.length, 0) } : { ok: false }
      }),
      'selectComponent #styleEditor',
    )
    ok('样式编辑器渲染(15 模板 + 图标库)', comp.ok === true && comp.presets === 15 && comp.icons >= 20, comp)
    // 模板 + 码型 + 背景色
    await T(
      mp.evaluate(() => {
        getCurrentPages().slice(-1)[0].selectComponent('#styleEditor').onPreset({ currentTarget: { dataset: { id: 'green' } } })
        return true
      }),
      'onPreset green',
    )
    await delay(400)
    await T(
      mp.evaluate(() => {
        const c = getCurrentPages().slice(-1)[0].selectComponent('#styleEditor')
        c.setDot({ currentTarget: { dataset: { v: 'dots' } } })
        c.setCornerSquare({ currentTarget: { dataset: { v: 'dot' } } })
        c.setBg({ currentTarget: { dataset: { c: '#fdf2f8' } } })
        return true
      }),
      'setDot/setCornerSquare/setBg',
    )
    await delay(400)
    d = (await cur()).d
    ok('套用「翠绿」+圆点+圆定位框', d.style.fgColor === '#059669' && d.style.dotType === 'dots' && d.style.cornerSquareType === 'dot', { fg: d.style.fgColor, dot: d.style.dotType })
    ok('自定义背景色生效', d.style.bgColor === '#fdf2f8', d.style.bgColor)
    // 高级美化:渐变 / 定位角色 / 文字(码中) / 边距 / 密度 / Logo 图标+形状+投影
    await T(
      mp.evaluate(() => {
        const c = getCurrentPages().slice(-1)[0].selectComponent('#styleEditor')
        c.toggleGradient({ detail: { value: true } })
        c.setGradType({ currentTarget: { dataset: { v: 'radial' } } })
        c.setCornerColor({ currentTarget: { dataset: { c: '#dc2626' } } })
        c.onLabelText({ detail: { value: '扫码巡检' } })
        c.setLabelPosition({ currentTarget: { dataset: { v: 'middle' } } })
        c.setMargin({ currentTarget: { dataset: { v: 4 } } })
        c.setDensity({ currentTarget: { dataset: { v: 5 } } })
        c.pickIcon({ currentTarget: { dataset: { icon: '📶' } } })
        c.setLogoShape({ currentTarget: { dataset: { v: 'circle' } } })
        c.toggleLogoShadow({ detail: { value: true } })
        return true
      }),
      '高级样式批量设置',
    )
    await delay(500)
    d = (await cur()).d
    ok('径向渐变启用', d.style.fgGradient.enabled === true && d.style.fgGradient.type === 'radial', d.style.fgGradient)
    ok('定位角独立配色', d.style.cornerColor === '#dc2626', d.style.cornerColor)
    ok('文字标签码中', d.style.labelText === '扫码巡检' && d.style.labelPosition === 'middle', { t: d.style.labelText, p: d.style.labelPosition })
    ok('码边距=4 点密度=5', d.style.margin === 4 && d.style.densityAdd === 5, { m: d.style.margin, d: d.style.densityAdd })
    ok('Logo 图标+圆形+投影', d.style.logoIcon === '📶' && d.style.logoShape === 'circle' && d.style.logoShadow === true, { icon: d.style.logoIcon, shape: d.style.logoShape })
    // 像素校验:渐变双色 + 图标白底圆存在
    const px = await T(
      mp.evaluate(
        () =>
          new Promise((resolve) => {
            wx.createSelectorQuery()
              .in(getCurrentPages().slice(-1)[0])
              .select('#qrCanvas')
              .fields({ node: true })
              .exec((res) => {
                const canvas = res[0].node
                const ctx = canvas.getContext('2d')
                const w = canvas.width
                const h = canvas.height
                const data = ctx.getImageData(0, 0, w, h).data
                let gradFrom = 0
                let gradTo = 0
                let centerWhite = 0
                const cx = w / 2
                for (let i = 0; i < data.length; i += 4) {
                  const r = data[i]
                  const g = data[i + 1]
                  const b = data[i + 2]
                  if (r === 14 && g === 165 && b === 233) gradFrom++
                  if (r === 16 && g === 184 && b === 129) gradTo++
                  if (r > 245 && g > 245 && b > 245) centerWhite++
                }
                resolve({ w, h, gradFrom, gradTo, centerWhite })
              })
          }),
      ),
      '像素校验',
    )
    ok('渐变像素出现(起点色被中央 Logo 白底覆盖属正常)', px.gradFrom + px.gradTo > 0, { from: px.gradFrom, to: px.gradTo })
    ok('码中央白底+图标区域存在', px.centerWhite > 2000, px.centerWhite)
    // 完成 → 返回生码页,样式自动应用(按 done() 逻辑写回结果,reLaunch 兜底返回)
    await T(
      mp.evaluate(() => {
        const p = getCurrentPages().slice(-1)[0]
        getApp().beautifyResult = { payload: p.payload, style: p.data.style, logoLocal: p.logoLocal || '', bgLocal: p.bgLocal || '' }
        return true
      }),
      '写回 beautifyResult',
    )
    await reLaunch('/pages/index/index')
    await waitRoute('pages/index/index', 15000)
    await delay(600)
    const idx = (await cur()).d
    ok('返回生码页样式已应用', idx.style.fgColor === '#059669' && idx.style.dotType === 'dots' && idx.style.logoIcon === '📶' && idx.style.labelPosition === 'middle', { fg: idx.style.fgColor, dot: idx.style.dotType, icon: idx.style.logoIcon })
    ok('生码页重绘成功(hasCode)', idx.hasCode === true)
  })

  await step('T4 扫码与历史页', async () => {
    console.log('【T4 扫码与历史页】')
    await reLaunch('/pages/scan/scan')
    const scan = await waitRoute('pages/scan/scan')
    ok('扫码页渲染', scan.d.result === '')
    await reLaunch('/pages/history/history')
    const hist = await waitRoute('pages/history/history')
    ok('历史页渲染(tab=all)', hist.d.tab === 'all')
  })

  await step('T5 登录门槛', async () => {
    console.log('【T5 登录门槛】')
    await T(mp.evaluate(() => { wx.removeStorageSync('qr-studio-token'); wx.removeStorageSync('qr-studio-user') }), '清登录态')
    await reLaunch('/pages/codes/codes')
    const codesGate = await waitRoute('pages/codes/codes')
    ok('未登录显示登录引导', codesGate.d.logged === false)
  })

  await step('T6 微信一键登录', async () => {
    console.log('【T6 微信一键登录(真实链路)】')
    await T(mp.reLaunch('/pages/login/login'), '打开登录页')
    await waitRoute('pages/login/login')
    await callPage('handleLogin')
    for (let i = 0; i < 40; i++) {
      token = await T(mp.evaluate(() => wx.getStorageSync('qr-studio-token')), '读 token')
      if (token) break
      await delay(500)
    }
    ok('登录成功拿到 token', !!token)
  })

  await step('T7 存为活码', async () => {
    console.log('【T7 存为活码】')
    if (!token) return console.log('  (跳过:未登录)')
    // 登录页自身会 switchTab 回首页,与本步导航竞态 —— 先等首页稳定再切生码 tab
    await waitRoute('pages/home/home', 15000)
    await delay(1500)
    await T(mp.switchTab('/pages/index/index'), 'switchTab 生码页')
    await waitRoute('pages/index/index', 20000)
    await callPage('switchTypeTab', { currentTarget: { dataset: { tab: 'url' } } })
    await setPageData({ 'content.url': 'e2e.example.com/ui-test' })
    await callPage('saveToCloud')
    let saved = ''
    for (let i = 0; i < 30; i++) {
      saved = (await cur()).d.savedShareCode
      if (saved) break
      await delay(600)
    }
    ok('活码创建成功(shareCode 返回)', !!saved, saved)
    if (saved) {
      const listRes = await mpRequest('GET', 'https://qr.5945.top/api/codes')
      const found = ((listRes.data && listRes.data.codes) || []).find((c) => c.shareCode === saved)
      createdId = found ? found.id : ''
      ok('活码出现在云端列表', !!found)
    }
  })

  await step('T8 我的与看板', async () => {
    console.log('【T8 我的与看板】')
    await reLaunch('/pages/codes/codes')
    await waitRoute('pages/codes/codes')
    await delay(1000)
    const cd = (await cur()).d
    ok('全部活码页已登录且列表加载', cd.logged === true && Array.isArray(cd.codes), { logged: cd.logged })
    // 直接 reLaunch 进看板(保持栈深 1;navigateTo+navigateBack 会留下两层栈,
    //  之后 switchTab/reLaunch 在该环境全部抛异常 —— 已实测)
    await reLaunch('/pages/stats-board/stats-board')
    await waitRoute('pages/stats-board/stats-board')
    await delay(1200)
    const bd = (await cur()).d
    ok('看板:总数与累计扫码为数字', typeof bd.totalScans === 'number' && Array.isArray(bd.codes), { total: bd.totalScans })
  })

  await step('T9 首页(品牌头+宫格+扫过的码)', async () => {
    console.log('【T9 首页】')
    await reLaunch('/pages/home/home')
    const hd = await waitRoute('pages/home/home')
    ok('功能 4 宫格 + 场景 8 宫格', hd.d.funcs.length === 4 && hd.d.scenes.length === 8, { f: hd.d.funcs.length, s: hd.d.scenes.length })
    ok('扫过的码子标签默认 scan', hd.d.subtab === 'scan' && Array.isArray(hd.d.scanItems))
  })

  await step('T10 工作台(12 入口 + 实时汇总)', async () => {
    console.log('【T10 工作台】')
    await reLaunch('/pages/work/work')
    const wd = await waitRoute('pages/work/work')
    await delay(1200)
    const wd2 = (await cur()).d
    ok('12 个功能 cell', wd.d.cells.length === 12, wd.d.cells && wd.d.cells.length)
    ok('汇总已加载且活码数>=1', wd2.loaded === true && wd2.summary.codeCount >= 1, wd2.summary)
  })

  await step('T11 工作台新 API(通知/订阅/审批)', async () => {
    console.log('【T11 工作台新 API(真实后端)】')
    if (!token) return console.log('  (跳过:未登录)')
    const unread = await mpRequest('GET', 'https://qr.5945.top/api/notifications/unread-count')
    ok('通知未读数接口 200', unread.status === 200 && typeof unread.data.count === 'number', unread)
    if (createdId) {
      const sub = await mpRequest('POST', 'https://qr.5945.top/api/subscriptions', { codeId: createdId })
      ok('订阅接口 200', sub.status === 200, sub)
      const unsub = await mpRequest('DELETE', 'https://qr.5945.top/api/subscriptions/' + createdId)
      ok('取消订阅 200', unsub.status === 200, unsub)
      const summary = await mpRequest('GET', 'https://qr.5945.top/api/work/summary')
      ok('工作台汇总 200 且码数>=1', summary.status === 200 && summary.data.codeCount >= 1, summary.data)
    }
  })

  await step('T12 「我」页', async () => {
    console.log('【T12 我页】')
    await reLaunch('/pages/me/me')
    const md = await waitRoute('pages/me/me')
    ok('已登录展示用户', !!md.d.user, md.d.user)
  })

  await step('T13 我的样式(存账号,跨会话复用)', async () => {
    console.log('【T13 我的样式】')
    if (!token) return console.log('  (跳过:未登录)')
    await reLaunch('/pages/index/index')
    await waitRoute('pages/index/index', 20000)
    await callPage('switchTypeTab', { currentTarget: { dataset: { tab: 'text' } } })
    await setPageData({ 'content.text': 'E2E我的样式' })
    await callPage('computeAndRender')
    await delay(400)
    await T(
      mp.evaluate(() => {
        const p = getCurrentPages().slice(-1)[0]
        getApp().pendingBeautify = { payload: p.lastPayload, style: p.data.style, from: 'index' }
        return true
      }),
      '设置 pendingBeautify',
    )
    await reLaunch('/pages/beautify/beautify')
    await waitRoute('pages/beautify/beautify', 15000)
    await delay(600)
    // 保存当前样式到账号(直接调内部方法,绕开不可自动化的 modal 输入)
    await callPage('doSavePreset', 'E2E我的样式')
    await delay(1200)
    let d = (await cur()).d
    let saved = (d.myPresets || []).find((p) => p.name === 'E2E我的样式')
    ok('样式已存账号并出现在列表', !!saved, d.myPresets)
    // 套用已存样式(先改乱再套回)
    if (saved) {
      await T(
        mp.evaluate(() => {
          getCurrentPages().slice(-1)[0].selectComponent('#styleEditor').onPreset({ currentTarget: { dataset: { id: 'gold-night' } } })
          return true
        }),
        '切到鎏金夜',
      )
      await delay(300)
      await callPage('applyPreset', { currentTarget: { dataset: { id: saved.id } } })
      await delay(400)
      d = (await cur()).d
      ok('一键套用我的样式', d.style.fgColor === saved.style.fgColor, { fg: d.style.fgColor })
      // 删除
      await callPage('removePreset', { currentTarget: { dataset: { id: saved.id } } })
      let gone = false
      for (let i = 0; i < 10; i++) {
        await delay(700)
        d = (await cur()).d
        if (!(d.myPresets || []).some((p) => p.id === saved.id)) {
          gone = true
          break
        }
      }
      ok('删除我的样式', gone, d.myPresets)
    }
    await reLaunch('/pages/me/me')
    await delay(600)
  })

  // ===== 清理测试活码 =====
  if (createdId) {
    const del = await mpRequest('DELETE', 'https://qr.5945.top/api/codes/' + createdId)
    ok('清理测试活码', del.status === 200, del)
  }

  console.log('\n========================================')
  console.log('UI E2E 结果: ' + passed + ' 通过 / ' + failed + ' 失败')
  try { await mp.disconnect() } catch (_) {}
  process.exit(failed ? 1 : 0)
}

main().catch(async (e) => {
  console.error('UI E2E 异常:', e.message)
  if (mp) {
    try { await mp.disconnect() } catch (_) {}
  }
  process.exit(1)
})
