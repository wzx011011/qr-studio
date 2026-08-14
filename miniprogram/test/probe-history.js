// 探针:定位 history 页 navigateTo 超时的原因
const automator = require('miniprogram-automator')
const { execFile } = require('child_process')
const path = require('path')
const { promisify } = require('util')
const execFileAsync = promisify(execFile)

const CLI = 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'

async function connectOrLaunch() {
  try {
    return await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  } catch (e) {
    const cliDir = path.dirname(CLI)
    await execFileAsync(
      path.join(cliDir, 'node.exe'),
      [path.join(cliDir, 'cli.js'), 'auto', '--port', '9421', '--project', path.resolve(__dirname, '..'), '--auto-port', '9420'],
      { timeout: 90000, windowsHide: true },
    ).catch(() => {})
    for (let i = 0; i < 40; i++) {
      try {
        return await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
      } catch (e2) {
        await new Promise((r) => setTimeout(r, 800))
      }
    }
    throw new Error('无法连接自动化端口')
  }
}

async function main() {
  const mp = await connectOrLaunch()
  console.log('已连接')
  mp.on('console', (m) => {
    if (m.type === 'error' || m.type === 'warn') console.log('[console.' + m.type + ']', JSON.stringify(m.args).slice(0, 240))
  })

  // 从首页分别导航三个新页面,看是否只有 history 超时
  for (const route of ['/pages/history/history', '/pages/records/records?id=x', '/pages/stats-board/stats-board']) {
    const r = await mp.evaluate((u) => new Promise((resolve) => {
      const t = setTimeout(() => resolve('TIMEOUT'), 12000)
      wx.navigateTo({
        url: u,
        success: () => { clearTimeout(t); resolve('OK') },
        fail: (e) => { clearTimeout(t); resolve('FAIL:' + e.errMsg) },
      })
    }), route)
    console.log(route, '→', r)
    if (r === 'OK') {
      await mp.evaluate(() => new Promise((res) => wx.navigateBack({ complete: () => res() })))
    }
    await new Promise((r2) => setTimeout(r2, 600))
  }

  // history 页当前栈状态
  const stack = await mp.evaluate(() => getCurrentPages().map((p) => p.route))
  console.log('页面栈:', JSON.stringify(stack))
  await mp.disconnect()
}

main().catch((e) => {
  console.error('探针异常:', e.message)
  process.exit(1)
})
