// API 端到端测试:本地起临时后端,把小程序依赖的完整业务链打一遍。
// 用法: node test/api-e2e.js   (自动启动/清理后端与临时数据,不碰生产)
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 3211
const BASE = 'http://127.0.0.1:' + PORT
const BACKEND_DIR = path.resolve(__dirname, '../../backend')
const DATA_DIR = path.join(__dirname, '.e2e-data')
const UPLOAD_DIR = path.join(__dirname, '.e2e-uploads')

let passed = 0
let failed = 0
function ok(name, cond, extra) {
  if (cond) {
    passed++
    console.log('  ✅', name)
  } else {
    failed++
    console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra) : '')
  }
}

function req(method, url, { token, body } = {}) {
  return fetch(BASE + url, {
    method,
    headers: Object.assign(
      body !== undefined ? { 'Content-Type': 'application/json' } : {},
      token ? { Authorization: 'Bearer ' + token } : {},
    ),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
    .then(async (res) => ({ status: res.status, data: await res.json().catch(() => null) }))
    .catch((e) => ({ status: 0, data: { error: String(e) } }))
}

function reqRaw(method, url, { token } = {}) {
  return fetch(BASE + url, {
    method,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  })
    .then(async (res) => ({ status: res.status, text: await res.text(), type: res.headers.get('content-type') || '' }))
    .catch((e) => ({ status: 0, text: String(e), type: '' }))
}

function waitReady(deadlineMs) {
  const end = Date.now() + deadlineMs
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(BASE + '/api/share/__hc__')
        if (res.status === 404) return resolve()
      } catch (e) {}
      if (Date.now() > end) return reject(new Error('后端启动超时'))
      setTimeout(tick, 500)
    }
    tick()
  })
}

async function main() {
  fs.rmSync(DATA_DIR, { recursive: true, force: true })
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true })
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })

  console.log('▶ 启动本地后端 :', PORT)
  const backend = spawn('npx', ['tsx', 'src/index.ts'], {
    cwd: BACKEND_DIR,
    env: Object.assign({}, process.env, {
      PORT: String(PORT),
      DATA_DIR,
      UPLOAD_DIR,
      JWT_SECRET: 'e2e-test-secret',
      WX_APPID: '',
      WX_SECRET: '',
    }),
    stdio: 'ignore',
    shell: true,
  })
  await waitReady(30000)
  console.log('▶ 后端就绪\n')

  // ===== 认证 =====
  console.log('【认证】')
  const email = 'e2e_' + Date.now() + '@test.local'
  const reg = await req('POST', '/api/auth/register', { body: { email, password: 'e2e-test-pass', name: 'E2E测试' } })
  ok('注册返回 token+user', reg.status === 200 && !!reg.data.token && reg.data.user.name === 'E2E测试', reg)
  const token = reg.data.token

  const badLogin = await req('POST', '/api/auth/login', { body: { email, password: 'wrong-pass-xx' } })
  ok('错误密码登录 401', badLogin.status === 401, badLogin)

  const wxBad = await req('POST', '/api/auth/wx-login', { body: { code: 'DUMMY' } })
  ok('wx-login 假 code 返回 400(不 500)', wxBad.status === 400, wxBad)

  const noAuth = await req('GET', '/api/codes')
  ok('未登录访问 codes 返回 401', noAuth.status === 401, noAuth)

  // ===== 建码:9 种类型 =====
  console.log('\n【建码:小程序支持的 9 种类型】')
  const contents = {
    text: { type: 'text', text: 'E2E 文本内容' },
    url: { type: 'url', url: 'example.com/e2e' },
    wifi: { type: 'wifi', wifi: { ssid: 'E2E-Wifi', password: 'pass1234', encryption: 'WPA', hidden: false } },
    vcard: { type: 'vcard', vcard: { name: 'E2E', org: '', title: '', phone: '13800000000', email: '', url: '', address: '' } },
    phone: { type: 'phone', phone: '13800000000' },
    sms: { type: 'sms', smsNumber: '13800000000', smsMessage: 'hi' },
    email: { type: 'email', emailTo: 'a@b.c', emailSubject: '', emailBody: '' },
    file: { type: 'file' },
    page: { type: 'page', blocks: [
      { id: 'b1', type: 'heading', text: 'E2E 图文标题' },
      { id: 'b2', type: 'text', text: '正文内容' },
      { id: 'b3', type: 'divider' },
    ] },
  }
  const created = {}
  for (const t of Object.keys(contents)) {
    const r = await req('POST', '/api/codes', {
      token,
      body: { type: t, title: 'E2E-' + t, content: contents[t], style: { fgColor: '#1a1a2e' } },
    })
    ok('创建 ' + t + ' 码', r.status === 200 && !!r.data.code && !!r.data.code.shareCode, r)
    if (r.data.code) created[t] = r.data.code
  }

  // ===== 列表 =====
  const list = await req('GET', '/api/codes', { token })
  ok('列表返回 9 条', list.status === 200 && list.data.codes.length === 9, list.data.codes && list.data.codes.length)

  // ===== 扫码计数链(share 公开接口) =====
  console.log('\n【扫码计数 + 统计】')
  const shareCode = created.url.shareCode
  const before = await req('GET', '/api/share/' + shareCode)
  ok('公开获取活码内容', before.status === 200 && before.data.code.title === 'E2E-url', before)
  ok('page 码返回 blocks', (await req('GET', '/api/share/' + created.page.shareCode)).data.code.content.blocks.length === 3)

  for (let i = 0; i < 3; i++) await req('POST', '/api/share/' + shareCode + '/scan')
  const after = await req('GET', '/api/share/' + shareCode)
  ok('扫码 3 次后 scanCount=3', after.data.code.scanCount === 3, after.data.code.scanCount)

  const stats = await req('GET', '/api/codes/' + created.url.id + '/stats', { token })
  ok('统计 total=3 且有今日 daily', stats.status === 200 && stats.data.total === 3 && stats.data.daily.length >= 1, stats.data)

  // ===== 编辑 =====
  console.log('\n【编辑】')
  const upd = await req('PATCH', '/api/codes/' + created.url.id, {
    token,
    body: { title: 'E2E-url-改', content: { type: 'url', url: 'new.example.com' } },
  })
  ok('PATCH 改标题+内容', upd.status === 200 && upd.data.code.title === 'E2E-url-改', upd)

  const pageUpd = await req('PATCH', '/api/codes/' + created.page.id, {
    token,
    body: { content: { blocks: [{ id: 'x', type: 'text', text: '改后区块' }] } },
  })
  ok('PATCH 图文码 blocks', pageUpd.status === 200 && pageUpd.data.code.content.blocks.length === 1, pageUpd)

  // ===== 表单记录 =====
  console.log('\n【表单记录】')
  const formCode = (await req('POST', '/api/codes', {
    token,
    body: {
      type: 'form',
      title: 'E2E-表单',
      content: { fields: [ { id: 'name', label: '姓名' }, { id: 'phone', label: '电话' } ] },
    },
  })).data.code
  const submit = await req('POST', '/api/share/' + formCode.shareCode + '/submit', {
    body: { name: '张三', phone: '13900000000' },
  })
  ok('公开提交表单', submit.status === 200 && submit.data.ok, submit)
  const records = await req('GET', '/api/codes/' + formCode.id + '/records', { token })
  ok('记录列表 1 条且字段对', records.status === 200 && records.data.records.length === 1 && records.data.records[0].data.name === '张三', records.data)

  // ===== 权限隔离 =====
  console.log('\n【权限】')
  const other = await req('POST', '/api/auth/register', { body: { email: 'e2e2_' + Date.now() + '@test.local', password: 'e2e-test-pass', name: 'B' } })
  const otherView = await req('GET', '/api/codes/' + created.url.id, { token: other.data.token })
  ok('他人访问我的码 404', otherView.status === 404, otherView)

  // ===== 云端扫码历史 =====
  console.log('\n【云端扫码历史】')
  const h1 = await req('POST', '/api/history', {
    token,
    body: { kind: 'live', shareCode: 'AbCd2345', title: 'E2E活码', typeLabel: '网址', scanCount: 3 },
  })
  ok('新增历史(live)', h1.status === 200 && !!h1.data.item.id, h1)
  const h1id = h1.data.item.id

  const h1b = await req('POST', '/api/history', {
    token,
    body: { kind: 'live', shareCode: 'AbCd2345', title: 'E2E活码-改', typeLabel: '网址', scanCount: 5 },
  })
  ok('同键去重(upsert 不新增)', h1b.status === 200 && h1b.data.item.id === h1id, h1b.data && h1b.data.item)

  const h2 = await req('POST', '/api/history', {
    token,
    body: { kind: 'raw', text: 'https://other.example.com' },
  })
  ok('新增历史(raw)', h2.status === 200 && !!h2.data.item.id, h2)

  const hl = await req('GET', '/api/history', { token })
  ok('列表 2 条且新→旧', hl.status === 200 && hl.data.items.length === 2, hl.data.items && hl.data.items.length)

  const hf = await req('PATCH', '/api/history/' + h1id, { token, body: { fav: true } })
  ok('收藏成功', hf.status === 200, hf)
  const hl2 = await req('GET', '/api/history', { token })
  ok('收藏状态已落库', hl2.data.items.find((x) => x.id === h1id).fav === true)

  const hDel = await req('DELETE', '/api/history/' + h1id, { token })
  ok('删除单条', hDel.status === 200, hDel)
  const hOther = await req('DELETE', '/api/history/' + h2.data.item.id, { token: other.data.token })
  ok('他人删除我的历史 404(隔离)', hOther.status === 404, hOther)

  const hClear = await req('DELETE', '/api/history', { token })
  ok('清空历史', hClear.status === 200, hClear)
  const hl3 = await req('GET', '/api/history', { token })
  ok('清空后列表为空', hl3.data.items.length === 0)

  // ===== CSV 导出 =====
  console.log('\n【CSV 导出】')
  const csv = await reqRaw('GET', '/api/codes/' + formCode.id + '/records/export', { token })
  ok('导出 200 且 content-type 为 csv', csv.status === 200 && /csv|text/.test(csv.type), { s: csv.status, t: csv.type })
  ok('CSV 含表头与数据', csv.text.indexOf('姓名') >= 0 && csv.text.indexOf('张三') >= 0, csv.text.slice(0, 80))

  // ===== 删除 =====
  console.log('\n【删除】')
  const del = await req('DELETE', '/api/codes/' + created.text.id, { token })
  ok('删除码', del.status === 200 && del.data.ok, del)
  const list2 = await req('GET', '/api/codes', { token })
  ok('删除后列表 9 条(含表单码)', list2.data.codes.length === 9, list2.data.codes.length)

  // ===== 汇总 =====
  console.log('\n========================================')
  console.log('结果: ' + passed + ' 通过 / ' + failed + ' 失败')
  // Windows + shell:true 时 kill 只杀 cmd 外壳,必须杀进程树才能释放 sqlite 文件句柄
  if (process.platform === 'win32') {
    spawn('taskkill', ['/F', '/T', '/PID', String(backend.pid)], { stdio: 'ignore' })
  } else {
    backend.kill()
  }
  setTimeout(() => {
    // Windows 下后端进程释放文件句柄有延迟,清理做重试且失败不阻塞退出
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(DATA_DIR, { recursive: true, force: true })
        fs.rmSync(UPLOAD_DIR, { recursive: true, force: true })
        break
      } catch (e) {
        if (i === 4) console.log('(临时目录清理跳过,可手动删除 test/.e2e-*)')
      }
    }
    process.exit(failed ? 1 : 0)
  }, 1500)
}

main().catch((e) => {
  console.error('E2E 运行异常:', e)
  process.exit(1)
})
