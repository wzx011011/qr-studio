const { TOKEN_KEY, USER_KEY } = require('../config/index')

// 纯存储操作,无外部依赖,供 request/auth 共用以避免循环依赖
module.exports = {
  getToken() {
    return wx.getStorageSync(TOKEN_KEY)
  },
  setToken(token) {
    if (token) wx.setStorageSync(TOKEN_KEY, token)
    else wx.removeStorageSync(TOKEN_KEY)
  },
  getUser() {
    return wx.getStorageSync(USER_KEY)
  },
  setUser(user) {
    if (user) wx.setStorageSync(USER_KEY, user)
    else wx.removeStorageSync(USER_KEY)
  },
  clearAuth() {
    wx.removeStorageSync(TOKEN_KEY)
    wx.removeStorageSync(USER_KEY)
  },
}
