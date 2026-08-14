const { listCodes } = require('../../api/codes')
const workApi = require('../../api/work')
const { aiFill } = require('../../api/share')

Page({
  data: {
    codes: [],
    codeId: '',
    selectedTitle: '',
    fields: [],
    raw: '',
    parsed: [],
    submitting: false,
    aiBusy: false,
  },

  onShow() {
    listCodes()
      .then((codes) => {
        const forms = codes.filter((c) => c.type === 'form')
        const keep = this.data.codeId && forms.some((c) => c.id === this.data.codeId) ? this.data.codeId : forms[0] ? forms[0].id : ''
        this.setData({
          codes: forms.map((c) => ({ id: c.id, title: c.title || '表单', shareCode: c.shareCode })),
          codeId: keep,
          selectedTitle: (forms.find((c) => c.id === keep) || {}).title || '',
        })
        if (keep) this.loadFields(keep)
      })
      .catch((e) => wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' }))
  },

  loadFields(codeId) {
    const code = this.data.codes.find((c) => c.id === codeId)
    // 字段定义从 /api/codes/:id 拿 content.fields
    const { getCode } = require('../../api/codes')
    getCode(codeId)
      .then((c) => {
        const fields = (c.content && c.content.fields) || []
        this.setData({ fields, parsed: [] })
      })
      .catch(() => {
        this.setData({ fields: [], parsed: [] })
        if (code) wx.showToast({ title: '读取表单字段失败', icon: 'none' })
      })
  },

  pickCode(e) {
    const idx = Number(e.detail.value)
    const code = this.data.codes[idx]
    if (!code) return
    this.setData({ codeId: code.id, selectedTitle: code.title })
    this.loadFields(code.id)
  },

  onRaw(e) {
    this.setData({ raw: e.detail.value })
    this.parse()
  },

  /** AI 生成一行示例数据(按字段顺序拼成 CSV 行追加), 便于补录演示/测试 */
  aiGen() {
    const code = this.data.codes.find((c) => c.id === this.data.codeId)
    if (!code || !code.shareCode || !this.data.fields.length || this.data.aiBusy) return
    this.setData({ aiBusy: true })
    aiFill(code.shareCode)
      .then((d) => {
        const values = (d && d.values) || {}
        const line = this.data.fields
          .map((f) => String(values[f.id] != null ? values[f.id] : ''))
          .join(',')
        if (!line.replace(/,/g, '')) {
          wx.showToast({ title: 'AI 未生成内容', icon: 'none' })
          return
        }
        const raw = this.data.raw ? this.data.raw.replace(/\n+$/, '') + '\n' + line : line
        this.setData({ raw })
        this.parse()
        wx.showToast({ title: '已生成示例行,可修改', icon: 'none' })
      })
      .catch((e) => {
        const msg = e && e.statusCode === 404 ? 'AI 功能未开启' : (e && e.message) || 'AI 生成失败'
        wx.showToast({ title: msg, icon: 'none' })
      })
      .then(() => this.setData({ aiBusy: false }))
  },

  // 每行一条记录,逗号/制表符分隔,按字段顺序对齐
  parse() {
    const raw = this.data.raw.trim()
    if (!raw || !this.data.fields.length) {
      this.setData({ parsed: [] })
      return
    }
    const lines = raw.split(/\n+/).filter(Boolean).slice(0, 500)
    const parsed = lines.map((line, i) => {
      const cells = line.split(/[,\t,]/).map((s) => s.trim())
      const data = {}
      this.data.fields.forEach((f, j) => {
        data[f.id] = cells[j] || ''
      })
      return { idx: i + 1, data, preview: cells.join(' | ').slice(0, 40) }
    })
    this.setData({ parsed })
  },

  submit() {
    if (!this.data.codeId) {
      wx.showToast({ title: '请先选择表单活码', icon: 'none' })
      return
    }
    if (!this.data.parsed.length) {
      wx.showToast({ title: '没有可导入的记录', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    workApi
      .batchAddRecords(this.data.codeId, this.data.parsed.map((p) => p.data))
      .then((d) => {
        const serials = (d && d.serials) || []
        const serialTip = serials.length
          ? '，凭证号 #' + serials[0] + (serials.length > 1 ? ' ~ #' + serials[serials.length - 1] : '')
          : ''
        this.setData({ submitting: false, raw: '', parsed: [] })
        wx.showModal({
          title: '导入成功',
          content: '已添加 ' + ((d && d.count) || 0) + ' 条记录(待审核)' + serialTip + ',可到「工作台-审批」处理',
          showCancel: false,
        })
      })
      .catch((e) => {
        this.setData({ submitting: false })
        wx.showToast({ title: (e && e.message) || '导入失败', icon: 'none' })
      })
  },
})
