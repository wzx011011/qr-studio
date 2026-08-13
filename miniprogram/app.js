const { getToken, getUser } = require('./utils/store')

App({
  globalData: {
    user: null,
  },

  onLaunch() {
    // 启动时恢复登录态(若有 token 则记录当前用户)
    this.globalData.user = getUser() || null
    this.globalData.hasToken = !!getToken()
  },
})
