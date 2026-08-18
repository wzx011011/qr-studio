const { getCode, updateCode } = require('../../api/codes')
const { uploadFile } = require('../../api/upload')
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
    fileSize: 0,
    filePath: '',
    fileList: [],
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
              logo: '', logoIcon: '', logoSize: 0.35, logoMargin: 8,
              logoShape: 'rounded', logoShadow: false,
              fgGradient: { enabled: false, type: 'linear', from: '#0ea5e9', to: '#10b981' },
              cornerColor: '', bgImage: '', labelText: '', labelPosition: 'bottom', densityAdd: 0,
            },
            code.style || {},
          ),
          fileName: code.fileName || '',
          fileSize: code.fileSize || 0,
          filePath: '',
          fileList: ((content.files && Array.isArray(content.files)) ? content.files : (code.fileUrl ? [{ url: code.fileUrl, name: code.fileName || '文件', size: code.fileSize || 0 }] : [])).map((f) => ({
            url: f.url,
            name: f.name || '文件',
            size: f.size || 0,
            path: '',
          })),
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

  chooseReplacementFile() {
    wx.showActionSheet({
      itemList: ['📁 从微信聊天选择文件', '🖼️ 从相册选择图片/视频'],
      success: (r) => {
        if (r.tapIndex === 0) {
          wx.chooseMessageFile({
            count: 1,
            success: (res) => {
              const f = res.tempFiles && res.tempFiles[0]
              if (f) this.setData({ filePath: f.path, fileName: f.name, fileSize: f.size })
            },
          })
        } else {
          wx.chooseMedia({
            count: 1,
            mediaType: ['image', 'video'],
            success: (res) => {
              const f = res.tempFiles && res.tempFiles[0]
              if (f) this.setData({ filePath: f.tempFilePath, fileName: f.fileType === 'video' ? '相册视频.mp4' : '相册图片.jpg', fileSize: f.size })
            },
          })
        }
      },
    })
  },

  saveReplacementFile() {
    if (!this.data.filePath) {
      wx.showToast({ title: '请先选择新文件', icon: 'none' })
      return
    }
    wx.showLoading({ title: '上传并更新', mask: true })
    uploadFile(this.data.filePath, this.data.fileName)
      .then((up) => {
        const item = { url: up.fileUrl, name: up.fileName || this.data.fileName, size: up.fileSize || this.data.fileSize }
        return updateCode(this.data.id, {
          fileUrl: item.url,
          fileName: item.name,
          fileSize: item.size,
          content: { files: [item] },
        }).then(() => item)
      })
      .then((item) => {
        wx.hideLoading()
        this.setData({ fileName: item.name, fileSize: item.size, filePath: '', fileList: [item] })
        wx.showToast({ title: '原二维码文件已更新', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '更新失败', icon: 'none' })
      })
  },

  // ---------- 样式编辑器事件(独立美化编辑器页返回后应用) ----------
  onStyleLogo(e) {
    this.logoLocal = e.detail.local
    this.setData({ 'style.logo': e.detail.url, 'style.logoIcon': e.detail.logoIcon || '' })
    this.render()
  },

  onStyleBgImage(e) {
    this.bgLocal = e.detail.local
    this.setData({ 'style.bgImage': e.detail.url })
    this.render()
  },

  // 独立美化编辑器:进入 + 返回应用
  openBeautify() {
    const payload = this.currentPayload()
    if (!payload) {
      wx.showToast({ title: '暂无可美化的码', icon: 'none' })
      return
    }
    const app = getApp()
    app.pendingBeautify = { payload, style: this.data.style, from: 'codes-edit' }
    wx.navigateTo({ url: '/pages/beautify/beautify' })
  },

  onShow() {
    const app = getApp()
    if (app && app.beautifyResult) {
      const r = app.beautifyResult
      app.beautifyResult = null
      if (r.logoLocal) this.logoLocal = r.logoLocal
      if (r.bgLocal) this.bgLocal = r.bgLocal
      this.setData({ style: r.style })
      this.render()
    }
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
          logoIcon: s.logoIcon || '',
          logoSize: s.logoSize,
          logoMargin: s.logoMargin,
          logoShape: s.logoShape,
          logoShadow: s.logoShadow,
          fgGradient: s.fgGradient,
          cornerColor: s.cornerColor || '',
          bgImage: this.bgLocal || s.bgImage || '',
          labelText: s.labelText || '',
          labelPosition: s.labelPosition || 'bottom',
          densityAdd: s.densityAdd || 0,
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
