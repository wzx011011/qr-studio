const { request } = require('../../utils/request')
const { listCodes } = require('../../api/codes')
const { BASE_URL } = require('../../config/index')
const store = require('../../utils/store')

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

/** 记录的所有字段值拼成一行文本,供关键词匹配 */
function searchText(rec, fields) {
  const parts = fields.length
    ? fields.map((f) => valText(rec.data[f.id]))
    : Object.keys(rec.data).map((k) => valText(rec.data[k]))
  return parts.join(' ').toLowerCase()
}

Page({
  data: {
    loading: true,
    // 无 id:表单数据总览(工作台直入)
    mode: 'one',
    forms: [],
    logged: true,
    title: '',
    fields: [],
    records: [],
    shown: [],
    keyword: '',
    exporting: false,
  },

  onLoad(q) {
    this.codeId = q && q.id
    if (this.codeId) {
      this.setData({ mode: 'one' })
      this.loadOne(this.codeId)
    } else {
      this.setData({ mode: 'all', loading: true })
      this.loadOverview()
    }
  },

  /** 总览:列出我的全部表单码 + 记录数 */
  loadOverview() {
    const workApi = require('../../api/work')
    workApi
      .recordsOverview()
      .then((forms) => {
        this.setData({
          loading: false,
          logged: true,
          forms: forms.map((f) => ({
            id: f.id,
            title: f.title,
            count: f.count,
            fieldLabels: (f.fields || []).slice(0, 4).map((x) => x.label).join(' / '),
            lastText: f.lastAt ? '最近提交 ' + fmt(f.lastAt) : '还没有提交',
          })),
        })
      })
      .catch((e) => {
        // 未登录或失败:本地码列表兜底(仅提示)
        this.setData({ loading: false, logged: false })
        listCodes()
          .then((codes) => {
            const forms = codes.filter((c) => c.type === 'form')
            this.setData({
              forms: forms.map((c) => ({ id: c.id, title: c.title || '表单', count: 0, fieldLabels: '', lastText: '登录后查看记录' })),
            })
          })
          .catch(() => {})
      })
  },

  openForm(e) {
    const f = this.data.forms[e.currentTarget.dataset.idx]
    if (!f) return
    wx.navigateTo({ url: '/pages/records/records?id=' + f.id })
  },

  loadOne(codeId) {
    this.setData({ loading: true })
    Promise.all([
      request({ url: '/api/codes/' + codeId }).then((d) => d.code),
      request({ url: '/api/codes/' + codeId + '/records' }).then((d) => d.records || []),
    ])
      .then(([code, records]) => {
        const fields = (code.content && code.content.fields) || []
        const decorated = records.map((r) => {
          const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data || {}
          const preview = []
          if (fields.length) {
            fields.slice(0, 3).forEach((f) => preview.push({ label: f.label || f.id, value: valText(data[f.id]) }))
          } else {
            Object.keys(data)
              .slice(0, 3)
              .forEach((k) => preview.push({ label: k, value: valText(data[k]) }))
          }
          return Object.assign({}, r, { data, preview, tsText: fmt(r.createdAt), st: searchText({ data }, fields) })
        })
        this.setData({ loading: false, title: code.title || '表单', fields, records: decorated, shown: decorated })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  onKeyword(e) {
    const kw = (e.detail.value || '').trim().toLowerCase()
    const shown = kw
      ? this.data.records.filter((r) => r.st.indexOf(kw) >= 0)
      : this.data.records
    this.setData({ keyword: e.detail.value, shown })
  },

  showDetail(e) {
    const rec = this.data.shown[e.currentTarget.dataset.idx]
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

  /** 复制当前筛选结果(全部字段) */
  copyFiltered() {
    const fields = this.data.fields
    const rows = this.data.shown.map((rec, i) => {
      const cells = fields.length
        ? fields.map((f) => valText(rec.data[f.id]))
        : Object.keys(rec.data).map((k) => valText(rec.data[k]))
      return '#' + (this.data.shown.length - i) + ' ' + rec.tsText + '\n  ' + cells.join(' | ')
    })
    wx.setClipboardData({
      data: rows.join('\n') || '(空)',
      success: () => wx.showToast({ title: '已复制 ' + this.data.shown.length + ' 条', icon: 'success' }),
    })
  },

  /** 导出 CSV:下载后端生成的文件 → 转发到聊天;失败降级为复制全文 */
  exportCsv() {
    if (this.data.exporting) return
    this.setData({ exporting: true })
    wx.downloadFile({
      url: BASE_URL + '/api/codes/' + this.codeId + '/records/export',
      header: { Authorization: 'Bearer ' + (store.getToken() || '') },
      success: (res) => {
        if (res.statusCode !== 200) {
          this.exportFallback()
          return
        }
        wx.shareFileMessage({
          filePath: res.tempFilePath,
          fileName: (this.data.title || '表单') + '-记录.csv',
          success: () => wx.showToast({ title: '已发送', icon: 'success' }),
          fail: () => {
            // 不在聊天上下文/不支持转发文件 → 降级复制
            const fs = wx.getFileSystemManager()
            fs.readFile({
              filePath: res.tempFilePath,
              encoding: 'utf-8',
              success: (r) => {
                wx.setClipboardData({
                  data: r.data,
                  success: () => wx.showToast({ title: 'CSV 已复制到剪贴板', icon: 'none' }),
                })
              },
              fail: () => this.exportFallback(),
            })
          },
          complete: () => this.setData({ exporting: false }),
        })
      },
      fail: () => {
        this.exportFallback()
        this.setData({ exporting: false })
      },
    })
  },

  exportFallback() {
    this.copyFiltered()
  },
})
