const { isLoggedIn } = require('../../utils/auth')
const store = require('../../utils/store')

Page({
  data: {
    user: null,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 })
    }
    this.setData({ user: isLoggedIn() ? store.getUser() : null })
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
})
