const { BASE_URL } = require('../config/index')
const store = require('./store')

/**
 * 统一请求封装:自动注入 token、401 清登录态并跳登录、统一错误。
 * resolve 业务数据(res.data),reject { statusCode, message }
 */
function request({ url, method = 'GET', data, header }) {
  return new Promise((resolve, reject) => {
    const token = store.getToken()
    const requestUrl = /^https?:\/\//.test(url) ? url : BASE_URL + url
    wx.request({
      url: requestUrl,
      method,
      data,
      header: Object.assign(
        // 无 body 时不能带 JSON Content-Type:Fastify 会因空 JSON 体拒收(400),
        // DELETE / 无参 POST 都会中招
        data !== undefined ? { 'Content-Type': 'application/json' } : {},
        token ? { Authorization: 'Bearer ' + token } : {},
        header || {},
      ),
      success(res) {
        if (res.statusCode === 401) {
          store.clearAuth()
          const pages = getCurrentPages()
          const cur = pages[pages.length - 1]
          if (cur && cur.route !== 'pages/login/login') {
            wx.reLaunch({ url: '/pages/login/login' })
          }
          reject({ statusCode: 401, message: '登录已过期' })
          return
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else {
          const msg =
            (res.data && (res.data.error || res.data.message)) || '请求失败(' + res.statusCode + ')'
          reject({ statusCode: res.statusCode, message: msg })
        }
      },
      fail(err) {
        const errMsg = (err && err.errMsg) || '未知网络错误'
        console.error('[request] wx.request failed', requestUrl, errMsg)
        reject({ statusCode: 0, message: '网络错误: ' + errMsg, errMsg })
      },
    })
  })
}

module.exports = { request }
