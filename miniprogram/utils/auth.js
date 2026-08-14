const store = require('./store')
const { request } = require('./request')

/** 调用 wx.login 拿 code → 后端 /api/auth/wx-login 换 token + user */
function wxLogin() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(loginRes) {
        if (!loginRes.code) {
          reject({ message: 'wx.login 未返回 code' })
          return
        }
        request({ url: '/api/auth/wx-login', method: 'POST', data: { code: loginRes.code } })
          .then((data) => {
            store.setToken(data.token)
            store.setUser(data.user)
            const app = getApp()
            if (app) app.globalData.user = data.user
            resolve(data.user)
          })
          .catch(reject)
      },
      fail(err) {
        const errMsg = (err && err.errMsg) || '未知错误'
        console.error('[auth] wx.login failed', errMsg)
        reject({ message: '微信登录调用失败: ' + errMsg, errMsg })
      },
    })
  })
}

function logout() {
  store.clearAuth()
  const app = getApp()
  if (app) app.globalData.user = null
}

function isLoggedIn() {
  return !!store.getToken()
}

module.exports = Object.assign({ wxLogin, logout, isLoggedIn }, store)
