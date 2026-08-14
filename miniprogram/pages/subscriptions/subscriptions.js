const workApi = require('../../api/work')
const { shareUrl } = require('../../config/index')

Page({
  data: {
    items: [],
    loading: true,
  },

  onShow() {
    this.load()
  },

  load() {
    this.setData({ loading: true })
    workApi
      .subscriptions()
      .then((codes) => {
        this.setData({
          loading: false,
          items: codes.map((c) => ({
            id: c.id,
            shareCode: c.shareCode,
            title: c.title || c.shareCode,
            scanCount: c.scanCount || 0,
            hasTask: !!c.taskFreq,
          })),
        })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  openCode(e) {
    const item = this.data.items.find((x) => x.id === e.currentTarget.dataset.id)
    if (!item) return
    wx.setClipboardData({
      data: shareUrl(item.shareCode),
      success: () => wx.showToast({ title: '访问链接已复制', icon: 'none' }),
    })
  },

  unsub(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '取消订阅',
      content: '取消后将不再关注该码的动态',
      success: (r) => {
        if (r.confirm) {
          workApi
            .unsubscribe(id)
            .then(() => {
              wx.showToast({ title: '已取消', icon: 'success' })
              this.load()
            })
            .catch((err) => wx.showToast({ title: (err && err.message) || '失败', icon: 'none' }))
        }
      },
    })
  },
})
