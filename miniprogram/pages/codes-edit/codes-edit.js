const { getCode, updateCode } = require('../../api/codes')
const { drawQR, getCanvasNode } = require('../../utils/qr-canvas')
const { buildPayload } = require('../../utils/payload')
const { shareUrl } = require('../../config/index')

const LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片', phone: '电话',
  sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

Page({
  data: {
    loading: true,
    saving: false,
    id: '',
    type: '',
    title: '',
    content: null,
    style: null,
    fileName: '',
    shareCode: '',
    editText: '',
    pageBlocks: [],
    labels: LABELS,
    hasCode: false,
  },

  onLoad(q) {
    this.setData({ id: q.id })
    getCode(q.id)
      .then((code) => {
        const content = code.content || {}
        let editText = ''
        if (code.type === 'text') editText = content.text || ''
        else if (code.type === 'url') editText = content.url || ''
        this.setData({
          loading: false,
          type: code.type,
          title: code.title || '',
          content,
          style: Object.assign(
            {
              fgColor: '#1a1a2e', bgColor: '#ffffff', margin: 2, ecLevel: 'M',
              dotType: 'square', cornerSquareType: 'square', cornerDotType: 'square',
              logo: '', logoSize: 0.35, logoMargin: 8,
              fgGradient: { enabled: false, type: 'linear', from: '#0ea5e9', to: '#10b981' },
              cornerColor: '', bgImage: '', labelText: '',
            },
            code.style || {},
          ),
          fileName: code.fileName || '',
          shareCode: code.shareCode,
          editText,
          pageBlocks: (content.blocks || []).map((b) => Object.assign({}, b)),
        })
        this.render()
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  onTitle(e) {
    this.setData({ title: e.detail.value })
  },

  onEditText(e) {
    const content = this.data.content || {}
    if (this.data.type === 'text') content.text = e.detail.value
    else if (this.data.type === 'url') content.url = e.detail.value
    this.setData({ editText: e.detail.value, content })
    this.render()
  },

  // ---------- 样式编辑器(style-editor 组件事件) ----------
  onStyleChange(e) {
    this.setData({ style: Object.assign({}, this.data.style, e.detail) })
    this.render()
  },

  onStylePreset(e) {
    const merge = Object.assign({}, this.data.style, e.detail)
    delete merge.logo
    this.setData({ style: merge })
    this.render()
  },

  onStyleLogo(e) {
    this.logoLocal = e.detail.local
    this.setData({ 'style.logo': e.detail.url })
    this.render()
  },

  onStyleBgImage(e) {
    this.bgLocal = e.detail.local
    this.setData({ 'style.bgImage': e.detail.url })
    this.render()
  },

  onBlocksChange(e) {
    this.setData({ pageBlocks: e.detail.blocks })
  },

  currentPayload() {
    const type = this.data.type
    if (type === 'file' || type === 'page' || type === 'form') {
      return this.data.shareCode ? shareUrl(this.data.shareCode) : ''
    }
    return buildPayload(Object.assign({ type }, this.data.content || {}))
  },

  render() {
    const payload = this.currentPayload()
    if (!payload) {
      this.setData({ hasCode: false })
      return
    }
    getCanvasNode(this, '#qrCanvas')
      .then((res) => {
        const s = this.data.style
        drawQR(res.node, {
          text: payload,
          size: 600,
          margin: s.margin == null ? 2 : s.margin,
          fgColor: s.fgColor,
          bgColor: s.bgColor || '#ffffff',
          ecLevel: s.ecLevel,
          dotType: s.dotType,
          cornerSquareType: s.cornerSquareType,
          cornerDotType: s.cornerDotType,
          logo: this.logoLocal || s.logo || '',
          logoSize: s.logoSize,
          logoMargin: s.logoMargin,
          fgGradient: s.fgGradient,
          cornerColor: s.cornerColor || '',
          bgImage: this.bgLocal || s.bgImage || '',
          labelText: s.labelText || '',
        })
        this.setData({ hasCode: true })
      })
      .catch(() => {})
  },

  save() {
    const { id, title, type, content, style, pageBlocks } = this.data
    const patch = { title, style }
    // 文本类同步内容改动;图文码同步区块;其他类型内容不变(引导重建)
    if (type === 'text' || type === 'url') patch.content = content
    if (type === 'page') patch.content = { blocks: pageBlocks }
    this.setData({ saving: true })
    updateCode(id, patch)
      .then(() => {
        this.setData({ saving: false })
        wx.showToast({ title: '已保存', icon: 'success' })
        setTimeout(() => wx.navigateBack(), 600)
      })
      .catch((e) => {
        this.setData({ saving: false })
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },

  copyLink(e) {
    wx.setClipboardData({
      data: shareUrl(e.currentTarget.dataset.code),
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
    })
  },
})
