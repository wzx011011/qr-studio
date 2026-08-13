const { request } = require('../utils/request')

// 微信登录(wx.login → /api/auth/wx-login)封装在 utils/auth.js,这里放其余认证接口
module.exports = {
  fetchMe: () => request({ url: '/api/auth/me' }),
}
