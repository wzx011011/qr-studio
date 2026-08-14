// 自动化调试:启动开发者工具 → 复现登录请求 → 抓取真实 errMsg
// 用法: node test/debug-login.js
const automator = require('miniprogram-automator')
const { execFile } = require('child_process')
const path = require('path')
const { promisify } = require('util')

const CLI = 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const PROJECT = 'E:\\ai\\qr-studio\\miniprogram'
const IDE_PORT = 9421
const AUTO_PORT = 9420
const execFileAsync = promisify(execFile)
let activeMiniProgram

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function withTimeout(promise, timeoutMs, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label + '超时')), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function closeMiniProgram(miniProgram) {
  try {
    await withTimeout(miniProgram.close(), 5000, '关闭开发者工具')
  } catch (_) {
    miniProgram.disconnect()
  }
}

async function connectWithRetry(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      return await automator.connect({ wsEndpoint: `ws://127.0.0.1:${AUTO_PORT}` })
    } catch (error) {
      lastError = error
      await delay(500)
    }
  }
  throw lastError
}

async function launchWithAutomation() {
  const cliDir = path.dirname(CLI)
  const { stdout, stderr } = await execFileAsync(
    path.join(cliDir, 'node.exe'),
    [
      path.join(cliDir, 'cli.js'),
      'auto',
      '--port',
      String(IDE_PORT),
      '--project',
      PROJECT,
      '--auto-port',
      String(AUTO_PORT),
    ],
    { timeout: 60000, windowsHide: true },
  )
  if (stdout.trim()) console.log(stdout.trim())
  if (stderr.trim()) console.error(stderr.trim())
  return connectWithRetry()
}

async function main() {
  console.log('启动开发者工具(自动化模式)...')
  const miniProgram = await launchWithAutomation()
  activeMiniProgram = miniProgram
  console.log('工具已启动')

  // ① 直接在小程序环境里复现网络请求,拿真实 errMsg
  const reqResult = await miniProgram.evaluate(() => {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ ok: false, errMsg: 'timeout 10s' }), 10000)
      wx.request({
        url: 'https://qr.5945.top/api/share/__probe__',
        success: (res) => {
          clearTimeout(t)
          resolve({ ok: true, status: res.statusCode })
        },
        fail: (err) => {
          clearTimeout(t)
          resolve({ ok: false, errMsg: err.errMsg })
        },
      })
    })
  })
  console.log('① wx.request 探测:', JSON.stringify(reqResult))
  if (!reqResult.ok) throw new Error('wx.request 探测失败: ' + JSON.stringify(reqResult))

  // ② 真实跑一遍 wx.login → 后端换 token(完整登录链路)
  const loginResult = await miniProgram.evaluate(() => {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ ok: false, step: 'timeout' }), 15000)
      wx.login({
        success: (r) => {
          if (!r.code) {
            clearTimeout(t)
            resolve({ ok: false, step: 'wx.login 无 code' })
            return
          }
          wx.request({
            url: 'https://qr.5945.top/api/auth/wx-login',
            method: 'POST',
            data: { code: r.code },
            header: { 'Content-Type': 'application/json' },
            success: (res) => {
              clearTimeout(t)
              resolve({
                ok: res.statusCode >= 200 && res.statusCode < 300,
                step: 'wx-login',
                status: res.statusCode,
                body:
                  typeof res.data === 'object'
                    ? { token: !!res.data.token, user: !!res.data.user }
                    : res.data,
              })
            },
            fail: (err) => {
              clearTimeout(t)
              resolve({ ok: false, step: 'wx-login 请求', errMsg: err.errMsg })
            },
          })
        },
        fail: (err) => {
          clearTimeout(t)
          resolve({ ok: false, step: 'wx.login', errMsg: err.errMsg })
        },
      })
    })
  })
  console.log('② 完整登录链路:', JSON.stringify(loginResult))
  if (!loginResult.ok || !loginResult.body.token || !loginResult.body.user) {
    throw new Error('完整登录链路失败: ' + JSON.stringify(loginResult))
  }

  // ③ 运行页面真实登录方法,覆盖 request 封装、状态持久化和登录后跳转
  await withTimeout(
    miniProgram.evaluate(() => {
      wx.removeStorageSync('qr-studio-token')
      wx.removeStorageSync('qr-studio-user')
      return true
    }),
    3000,
    '清理登录状态',
  )
  await withTimeout(miniProgram.reLaunch('/pages/login/login'), 10000, '打开登录页')
  const pageLoginResult = await withTimeout(
    miniProgram.evaluate(() => {
      return new Promise((resolve) => {
        const startedAt = Date.now()
        const readState = () => {
          const pages = getCurrentPages()
          const current = pages[pages.length - 1]
          return {
            ok:
              !!wx.getStorageSync('qr-studio-token') &&
              !!wx.getStorageSync('qr-studio-user') &&
              current &&
              current.route === 'pages/index/index',
            token: !!wx.getStorageSync('qr-studio-token'),
            user: !!wx.getStorageSync('qr-studio-user'),
            route: current && current.route,
          }
        }
        const current = getCurrentPages().slice(-1)[0]
        if (!current || typeof current.handleLogin !== 'function') {
          resolve({ ok: false, error: '登录页 handleLogin 不可用' })
          return
        }
        current.handleLogin()
        const timer = setInterval(() => {
          const state = readState()
          if (state.ok || Date.now() - startedAt >= 15000) {
            clearInterval(timer)
            resolve(state)
          }
        }, 250)
      })
    }),
    20000,
    '等待登录页面流程',
  )
  console.log('③ 登录页面流程:', JSON.stringify(pageLoginResult))
  if (!pageLoginResult || !pageLoginResult.ok || pageLoginResult.route !== 'pages/index/index') {
    throw new Error('登录页面流程失败: ' + JSON.stringify(pageLoginResult))
  }

  await closeMiniProgram(miniProgram)
  activeMiniProgram = null
  console.log('调试完成,工具已关闭')
}

main().catch(async (e) => {
  if (activeMiniProgram) {
    await closeMiniProgram(activeMiniProgram)
    activeMiniProgram = null
  }
  console.error('自动化失败:', e.message)
  process.exit(1)
})
