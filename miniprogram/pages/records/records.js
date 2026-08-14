const { request } = require('../../utils/request')

function fmt(ts) {
  const d = new Date(ts * 1000)
  return (
    d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
    String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
  )
}

function valText(v) {
  if (v == null) return '—'
  if (Array.isArray(v)) return v.join('、') || '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

Page({
  data: {
    loading: true,
    title: '',
    fields: [],
    records: [],
  },

  onLoad(q) {
    const id = q.id
    Promise.all([
      request({ url: '/api/codes/' + id }).then((d) => d.code),
      request({ url: '/api/codes/' + id + '/records' }).then((d) => d.records || []),
    ])
      .then(([code, records]) => {
        // 字段定义取自码内容(content.fields),记录按字段 label 渲染
        const fields = (code.content && code.content.fields) || []
        const decorated = records.map((r) => {
          const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data || {}
          const preview = fields
            .slice(0, 3)
            .map((f) => ({ label: f.label || f.id, value: valText(data[f.id]) }))
          if (!fields.length) {
            preview.length = 0
            Object.keys(data)
              .slice(0, 3)
              .forEach((k) => preview.push({ label: k, value: valText(data[k]) }))
          }
          return Object.assign({}, r, { data, preview, tsText: fmt(r.createdAt) })
        })
        this.setData({ loading: false, title: code.title || '表单', fields, records: decorated })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  showDetail(e) {
    const rec = this.data.records[e.currentTarget.dataset.idx]
    if (!rec) return
    const fields = this.data.fields
    let lines
    if (fields.length) {
      lines = fields.map((f) => f.label + ':' + valText(rec.data[f.id]))
    } else {
      lines = Object.keys(rec.data).map((k) => k + ':' + valText(rec.data[k]))
    }
    wx.showModal({
      title: '记录详情',
      content: lines.join('\n') + '\n\n' + rec.tsText,
      confirmText: '复制',
      cancelText: '关闭',
      success: (r) => {
        if (r.confirm) {
          wx.setClipboardData({ data: lines.join('\n') })
        }
      },
    })
  },
})
