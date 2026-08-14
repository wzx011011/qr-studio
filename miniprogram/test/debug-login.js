// 自动化调试:启动开发者工具 → 复现登录请求 → 抓取真实 errMsg
// 用法: node test/debug-login.js
const automator = require('miniprogram-automator')

const CLI = 'C:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat'
const PROJECT = 'E:\\ai\\qr-studio\\miniprogram'

async function main() {
  console.log('启动开发者工具(自动化模式)...')
  const miniProgram = await automator.launch({
    cliPath: CLI,
    projectPath: PROJECT,
    timeout: 60000,
  })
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
                body: typeof res.data === 'object' ? { token: !!res.data.token, user: res.data.user } : res.data,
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

  await miniProgram.close()
  console.log('调试完成,工具已关闭')
}

main().catch((e) => {
  console.error('自动化失败:', e.message)
  process.exit(1)
})
