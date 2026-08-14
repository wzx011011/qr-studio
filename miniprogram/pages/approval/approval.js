const workApi = require('../../api/work')

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  const p = (n) => (n < 10 ? '0' + n : n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

/** 记录 data(字段id→值)按表单字段定义渲染为 [{label, value}](无定义时回退键名) */
function toPairs(data, fields) {
  const fieldMap = {}
  ;(fields || []).forEach((f) => (fieldMap[f.id] = f.label))
  return Object.entries(data || {}).map(([k, v]) => ({ label: fieldMap[k] || k, value: String(v == null ? '' : v) }))
}

Page({
  data: {
    status: 'pending',
    items: [],
    loading: true,
  },

  onShow() {
    this.load()
  },

  setStatus(e) {
    this.setData({ status: e.currentTarget.dataset.s })
    this.load()
  },

  load() {
    this.setData({ loading: true })
    workApi
      .approvals(this.data.status)
      .then((records) => {
        this.setData({
          loading: false,
          items: records.map((r) => ({
            id: r.id,
            title: r.codeTitle || '表单',
            pairs: toPairs(r.data, r.fields),
            status: r.status,
            time: fmtTime(r.createdAt),
          })),
        })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  act(e) {
    const { id, act } = e.currentTarget.dataset
    workApi
      .approve(id, act)
      .then(() => {
        wx.showToast({ title: act === 'approved' ? '已通过' : '已拒绝', icon: 'success' })
        this.load()
      })
      .catch((err) => wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' }))
  },
})
