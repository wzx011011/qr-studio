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

  load() {
    this.setData({ loading: true })
    workApi
      .filledRecords()
      .then((records) => {
        this.setData({
          loading: false,
          items: records.map((r) => ({
            id: r.id,
            title: r.codeTitle || '表单',
            status: r.status,
            summary: Object.values(r.data || {}).filter(Boolean).join(' / ').slice(0, 40),
            time: fmtTime(r.createdAt),
          })),
        })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },
})
