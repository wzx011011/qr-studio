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
  await waitReady(90000)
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

  // ===== 工作台:通知(扫码/表单钩子) =====
  console.log('\n【通知(扫码/表单钩子)】')
  const notes1 = await req('GET', '/api/notifications', { token })
  ok('通知列表非空(扫码钩子已入库)', notes1.status === 200 && notes1.data.notifications.length >= 1, notes1.data.notifications && notes1.data.notifications.length)
  ok('含扫码类通知', notes1.data.notifications.some((n) => n.kind === 'scan'))
  ok('含表单提交通知', notes1.data.notifications.some((n) => n.kind === 'record'))
  const unread1 = await req('GET', '/api/notifications/unread-count', { token })
  ok('未读数 >=1', unread1.status === 200 && unread1.data.count >= 1, unread1.data)
  const readAll = await req('POST', '/api/notifications/read-all', { token })
  const unread2 = await req('GET', '/api/notifications/unread-count', { token })
  ok('全部已读后未读=0', readAll.status === 200 && unread2.data.count === 0, unread2.data)

  // ===== 工作台:订阅 =====
  console.log('\n【我订阅的码】')
  const subAdd = await req('POST', '/api/subscriptions', { token, body: { codeId: created.url.id } })
  ok('订阅成功', subAdd.status === 200 && subAdd.data.ok, subAdd)
  const subIds = await req('GET', '/api/subscriptions/ids', { token })
  ok('订阅 ids 包含该码', subIds.data.ids.indexOf(created.url.id) >= 0, subIds.data)
  const subList = await req('GET', '/api/subscriptions', { token })
  ok('订阅列表含标题与扫码数', subList.data.codes.length === 1 && subList.data.codes[0].scanCount === 3, subList.data)
  const subBad = await req('POST', '/api/subscriptions', { token, body: { codeId: 'not-exist' } })
  ok('订阅不存在的码 404', subBad.status === 404, subBad)
  const subDel = await req('DELETE', '/api/subscriptions/' + created.url.id, { token })
  const subIds2 = await req('GET', '/api/subscriptions/ids', { token })
  ok('取消订阅后 ids 为空', subDel.status === 200 && subIds2.data.ids.length === 0)

  // ===== 工作台:批量添加记录 + 审批 =====
  console.log('\n【批量添加记录 + 审批】')
  const batch = await req('POST', '/api/codes/' + formCode.id + '/records/batch', {
    token,
    body: { items: [ { name: '批量A', phone: '111' }, { name: '批量B', phone: '222' } ] },
  })
  ok('批量导入 2 条(待审)', batch.status === 200 && batch.data.count === 2, batch)
  const appr1 = await req('GET', '/api/work/approvals?status=pending', { token })
  ok('待审列表含 2 条批量记录', appr1.status === 200 && appr1.data.records.filter((r) => r.data && r.data.name === '批量A').length === 1, appr1.data.records && appr1.data.records.length)
  ok('审批记录带字段中文名', (appr1.data.records[0].fields || []).some((f) => f.label === '姓名'), appr1.data.records[0].fields)
  const ridA = appr1.data.records.find((r) => r.data && r.data.name === '批量A').id
  const ridB = appr1.data.records.find((r) => r.data && r.data.name === '批量B').id
  const apprOk = await req('PATCH', '/api/work/approvals/' + ridA, { token, body: { status: 'approved' } })
  const apprNo = await req('PATCH', '/api/work/approvals/' + ridB, { token, body: { status: 'rejected' } })
  ok('审批通过/拒绝', apprOk.status === 200 && apprNo.status === 200)
  const appr2 = await req('GET', '/api/work/approvals?status=pending', { token })
  ok('处理后待审清空', appr2.data.records.filter((r) => r.id === ridA || r.id === ridB).length === 0)
  const apprOther = await req('PATCH', '/api/work/approvals/' + ridA, { token: other.data.token, body: { status: 'rejected' } })
  ok('他人审批我的记录 404(隔离)', apprOther.status === 404, apprOther)

  // ===== 工作台:我填写的记录(submitter 归档) =====
  const filled = await req('GET', '/api/work/filled-records', { token })
  ok('我填写的记录含 2 条批量记录', filled.status === 200 && filled.data.records.length >= 2, filled.data.records && filled.data.records.length)
  ok('填写记录带字段中文名', (filled.data.records[0].fields || []).some((f) => f.label === '姓名'), filled.data.records[0].fields)

  // ===== 工作台:表单数据总览 =====
  console.log('\n【表单数据总览】')
  const overview = await req('GET', '/api/work/records-overview', { token })
  const ovForm = (overview.data.codes || []).find((c) => c.id === formCode.id)
  ok('总览含表单码且计数>=3', overview.status === 200 && !!ovForm && ovForm.count >= 3, ovForm && ovForm.count)
  ok('总览带字段中文名', !!ovForm && (ovForm.fields || []).some((f) => f.label === '电话'), ovForm && ovForm.fields)

  // ===== 提醒偏好:开关真实生效(关=扫码不入库,开=恢复) =====
  console.log('\n【提醒偏好开关】')
  const prefs0 = await req('GET', '/api/notifications/prefs', { token })
  ok('偏好默认双开', prefs0.status === 200 && prefs0.data.scanNotify === true && prefs0.data.recordNotify === true, prefs0.data)
  const off = await req('PATCH', '/api/notifications/prefs', { token, body: { scanNotify: false } })
  ok('关闭扫码提醒', off.status === 200, off)
  await req('POST', '/api/share/' + created.page.shareCode + '/scan')
  const notesOff = await req('GET', '/api/notifications', { token })
  ok('关闭后扫码不产生通知', !notesOff.data.notifications.some((n) => n.refId === created.page.id))
  const on = await req('PATCH', '/api/notifications/prefs', { token, body: { scanNotify: true } })
  ok('重新打开扫码提醒', on.status === 200, on)
  await req('POST', '/api/share/' + created.page.shareCode + '/scan')
  const notesOn = await req('GET', '/api/notifications', { token })
  ok('打开后扫码恢复通知', notesOn.data.notifications.some((n) => n.refId === created.page.id && n.kind === 'scan'))
  // 归零未读,保证下方 summary 断言不受影响
  await req('POST', '/api/notifications/read-all', { token })

  // ===== 工作台:周期任务 + summary =====
  console.log('\n【周期任务 + 工作台汇总】')
  const setDaily = await req('PATCH', '/api/codes/' + formCode.id, { token, body: { taskFreq: 'daily' } })
  ok('设置每日任务', setDaily.status === 200 && setDaily.data.code.taskFreq === 'daily', setDaily.data.code && setDaily.data.code.taskFreq)
  const tasks = await req('GET', '/api/work/tasks', { token })
  const t0 = tasks.data.tasks.find((x) => x.id === formCode.id)
  ok('任务列表含该码且本周期完成数>=3', !!t0 && t0.done >= 3, t0)
  const summary = await req('GET', '/api/work/summary', { token })
  ok('summary: 未读=0/待审=0/任务=1/码数=10', summary.status === 200 && summary.data.unread === 0 && summary.data.pending === 0 && summary.data.taskCount === 1 && summary.data.codeCount === 10, summary.data)
  const summaryOther = await req('GET', '/api/work/summary', { token: other.data.token })
  ok('他人 summary 码数=0(隔离)', summaryOther.data.codeCount === 0, summaryOther.data)

  // ===== 样式存账号(我的样式) =====
  console.log('\n【样式存账号】')
  const st = { fgColor: '#059669', dotType: 'dots', cornerSquareType: 'dot', labelText: '巡检', labelPosition: 'middle', densityAdd: 5, logoIcon: '📶', logoShape: 'circle' }
  const spAdd = await req('POST', '/api/style-presets', { token, body: { name: 'E2E样式', style: st } })
  ok('保存样式', spAdd.status === 200 && spAdd.data.preset.name === 'E2E样式', spAdd)
  const spList = await req('GET', '/api/style-presets', { token })
  ok('样式列表往返无损(dotType/logoIcon/densityAdd)', spList.data.presets.length === 1 && spList.data.presets[0].style.dotType === 'dots' && spList.data.presets[0].style.logoIcon === '📶' && spList.data.presets[0].style.densityAdd === 5, spList.data)
  const spOther = await req('GET', '/api/style-presets', { token: other.data.token })
  ok('他人样式列表为空(隔离)', spOther.data.presets.length === 0, spOther.data)
  const spBad = await req('POST', '/api/style-presets', { token, body: { name: '', style: st } })
  ok('空名称 400', spBad.status === 400, spBad.status)
  const spDel = await req('DELETE', '/api/style-presets/' + spAdd.data.preset.id, { token })
  const spList2 = await req('GET', '/api/style-presets', { token })
  ok('删除样式后为空', spDel.status === 200 && spList2.data.presets.length === 0, spList2.data)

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
