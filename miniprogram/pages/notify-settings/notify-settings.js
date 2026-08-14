const workApi = require('../../api/work')

const KEY = 'qr-studio-notify-prefs'

Page({
  data: {
    scanNotify: true,
    recordNotify: true,
  },

  onLoad() {
    // 本地缓存先渲染,云端为准
    const prefs = wx.getStorageSync(KEY) || {}
    this.setData({
      scanNotify: prefs.scanNotify !== false,
      recordNotify: prefs.recordNotify !== false,
    })
    workApi
      .getNotifyPrefs()
      .then((p) => this.setData({ scanNotify: !!p.scanNotify, recordNotify: !!p.recordNotify }))
      .catch(() => {})
  },

  // 开关写入云端(所有设备同步生效);离线时落本地,上线后以云端为准
  toggle(e) {
    const key = e.currentTarget.dataset.k
    const next = !this.data[key]
    this.setData({ [key]: next })
    wx.setStorageSync(KEY, { scanNotify: this.data.scanNotify, recordNotify: this.data.recordNotify })
    workApi
      .setNotifyPrefs({ [key]: next })
      .then(() => wx.showToast({ title: '已保存', icon: 'success' }))
      .catch(() => wx.showToast({ title: '已暂存,联网后同步', icon: 'none' }))
  },

  // 引导配置微信订阅消息(推送到微信「服务通知」)
  requestWxPush() {
    const TMPL_IDS = [] // 在 mp.weixin.qq.com「订阅消息」申领模板后填入模板 ID
    if (!TMPL_IDS.length) {
      wx.showModal({
        title: '推送暂未配置',
        content: '需在小程序管理后台「功能-订阅消息」申领模板并填入模板 ID 后,才能推送到微信「服务通知」。当前扫码/表单通知已在应用内「通知列表」实时生效。',
        showCancel: false,
      })
      return
    }
    wx.requestSubscribeMessage({
      tmplIds: TMPL_IDS,
      success: () => wx.showToast({ title: '订阅成功', icon: 'success' }),
      fail: () => wx.showToast({ title: '订阅未完成', icon: 'none' }),
    })
  },
})
