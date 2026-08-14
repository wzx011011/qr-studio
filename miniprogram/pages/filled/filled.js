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
          items: records.map((r) => {
            const fieldMap = {}
            ;(r.fields || []).forEach((f) => (fieldMap[f.id] = f.label))
            const summary = Object.entries(r.data || {})
              .filter(([, v]) => v)
              .map(([k, v]) => (fieldMap[k] || k) + ':' + String(v))
              .join(' ')
              .slice(0, 40)
            return {
              id: r.id,
              title: r.codeTitle || '表单',
              status: r.status,
              serial: r.serial,
              summary,
              time: fmtTime(r.createdAt),
            }
          }),
        })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },
})
