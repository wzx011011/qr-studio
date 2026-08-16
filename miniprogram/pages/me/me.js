const { isLoggedIn } = require('../../utils/auth')
const store = require('../../utils/store')

Page({
  data: {
    user: null,
    avatarText: '?',
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
    const user = isLoggedIn() ? store.getUser() : null
    this.setData({
      user,
      avatarText: user && user.name ? user.name.slice(0, 1) : '?',
    })
  },

  // 用户卡点击:已登录看名片,未登录去登录
  onUserCard() {
    if (this.data.user) wx.navigateTo({ url: '/pages/my-card/my-card' })
    else wx.navigateTo({ url: '/pages/login/login' })
  },

  openCard() {
    wx.navigateTo({ url: '/pages/my-card/my-card' })
  },

  openPrice() {
    wx.navigateTo({ url: '/pages/price/price' })
  },

  openHelp() {
    wx.navigateTo({ url: '/pages/help/help' })
  },

  openNotifySettings() {
    wx.navigateTo({ url: '/pages/notify-settings/notify-settings' })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后云端数据保留,下次登录可继续使用',
      success: (r) => {
        if (r.confirm) {
          store.clearAuth()
          this.setData({ user: null })
          wx.showToast({ title: '已退出', icon: 'success' })
        }
      },
    })
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

