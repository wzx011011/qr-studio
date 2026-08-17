const { request } = require('../../utils/request')

/** 网页扫码登录确认页: scene=t=xxx → wx.login → 确认 → 展示结果 */
Page({
  data: { status: 'loading', ticket: '', name: '' },

  onLoad(options) {
    const raw = decodeURIComponent(options.scene || options.q || '')
    const m = /t=([A-Za-z0-9]+)/.exec(raw)
    if (!m) {
      this.setData({ status: 'invalid' })
      return
    }
    const ticket = m[1]
    this.setData({ ticket })
    wx.login({
      success: (res) => {
        request({
          url: '/api/auth/web-login-confirm',
          method: 'POST',
          data: { code: res.code, ticket },
        })
          .then((d) => this.setData({ status: 'ok', name: (d && d.name) || '' }))
          .catch((e) => this.setData({ status: 'fail', failMsg: (e && e.message) || '确认失败' }))
      },
      fail: () => this.setData({ status: 'fail', failMsg: '微信登录失败' }),
    })
  },

  backHome() {
    wx.reLaunch({ url: '/pages/home/home' })
  },
})
