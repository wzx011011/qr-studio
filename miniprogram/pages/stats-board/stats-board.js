const { listCodes } = require('../../api/codes')

const LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片', phone: '电话',
  sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

Page({
  data: {
    loading: true,
    labels: LABELS,
    codes: [],
    totalScans: 0,
    top: [],
    recent: [],
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  load() {
    this.setData({ loading: true })
    return listCodes()
      .then((codes) => {
        const totalScans = codes.reduce((s, c) => s + (c.scanCount || 0), 0)
        const top = [...codes]
          .sort((a, b) => (b.scanCount || 0) - (a.scanCount || 0))
          .slice(0, 5)
          .map((c) => Object.assign({}, c, { pct: totalScans ? Math.max(4, Math.round(((c.scanCount || 0) / totalScans) * 100)) : 0 }))
        const recent = codes.slice(0, 5).map((c) =>
          Object.assign({}, c, {
            tsText: new Date(c.createdAt * 1000).toLocaleDateString(),
          }),
        )
        this.setData({ loading: false, codes, totalScans, top, recent })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  goStats(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },
})
