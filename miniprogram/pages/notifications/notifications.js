const workApi = require('../../api/work')

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const p = (n) => (n < 10 ? '0' + n : n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

Page({
  data: {
    items: [],
    loading: true,
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load(() => wx.stopPullDownRefresh())
  },

  load(done) {
    workApi
      .notifications()
      .then((list) => {
        this.setData({
          loading: false,
          items: list.map((n) => ({
            id: n.id,
            kind: n.kind,
            icon: n.kind === 'scan' ? '📈' : n.kind === 'record' ? '📋' : '🔔',
            color: n.kind === 'scan' ? 'c-green' : 'c-blue',
            title: n.title,
            body: n.body,
            time: fmtTime(n.createdAt),
            read: !!n.read,
          })),
        })
        // 进入页面即全部已读
        if (list.some((n) => !n.read)) workApi.readAll().catch(() => {})
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
      .finally(() => done && done())
  },
})
