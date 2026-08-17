const { drawQR, getCanvasNode } = require('../../utils/qr-canvas')
const styleApi = require('../../api/style')
const { isLoggedIn } = require('../../utils/auth')

const DEFAULT_STYLE = {
  fgColor: '#1a1a2e',
  bgColor: '#ffffff',
  margin: 2,
  ecLevel: 'M',
  dotType: 'square',
  cornerSquareType: 'square',
  cornerDotType: 'square',
  logo: '',
  logoIcon: '',
  logoSize: 0.35,
  logoMargin: 8,
  logoShape: 'rounded',
  logoShadow: false,
  fgGradient: { enabled: false, type: 'linear', from: '#0ea5e9', to: '#10b981' },
  cornerColor: '',
  bgImage: '',
  labelText: '',
  labelPosition: 'bottom',
  densityAdd: 0,
}

// 二维码美化编辑器(草料式独立页):顶部实时预览 + 全部样式设置 + 我的样式(存账号)
Page({
  data: {
    style: null,
    myPresets: [],
    presetLoading: false,
    canvasH: 0,
  },

  onLoad() {
    const p = (getApp() && getApp().pendingBeautify) || {}
    this.payload = p.payload || ' '
    this.from = p.from || 'index'
    this.setData({ style: Object.assign({}, DEFAULT_STYLE, p.style || {}) })
    this.render()
    this.loadMine()
  },

  render() {
    getCanvasNode(this, '#qrCanvas')
      .then((res) => {
        const s = this.data.style
        this.renderDone = drawQR(res.node, {
          text: this.payload,
          size: 600,
          margin: s.margin,
          fgColor: s.fgColor,
          bgColor: s.bgColor,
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
        this.renderDone.then((r) => this.setData({ canvasH: r.height }))
      })
      .catch(() => {})
  },

  // ---------- style-editor 组件事件 ----------
  onStyleChange(e) {
    this.setData({ style: Object.assign({}, this.data.style, e.detail) })
    this.render()
  },

  onStylePreset(e) {
    const merge = Object.assign({}, this.data.style, e.detail)
    delete merge.logo
    delete merge.logoIcon
    merge.ecLevel = this.data.style.ecLevel
    this.setData({ style: merge })
    this.render()
  },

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

  // ---------- 我的样式(存账号,跨设备复用) ----------
  loadMine() {
    if (!isLoggedIn()) return
    this.setData({ presetLoading: true })
    styleApi
      .listPresets()
      .then((list) => this.setData({ myPresets: list }))
      .catch(() => {})
      .then(() => this.setData({ presetLoading: false }))
  },

  saveMine() {
    if (!this.needLogin()) return
    wx.showModal({
      title: '保存为我的样式',
      editable: true,
      placeholderText: '输入样式名称',
      success: (r) => {
        if (!r.confirm) return
        this.doSavePreset(String(r.content || '').trim() || '我的样式 ' + (this.data.myPresets.length + 1))
      },
    })
  },

  needLogin() {
    if (isLoggedIn()) return true
    wx.showModal({
      title: '需要登录',
      content: '登录后可把样式保存到账号,跨设备复用',
      confirmText: '去登录',
      success: (r) => {
        if (r.confirm) wx.navigateTo({ url: '/pages/login/login' })
      },
    })
    return false
  },

  doSavePreset(name) {
    styleApi
      .savePreset(name, this.data.style)
      .then(() => {
        wx.showToast({ title: '已保存', icon: 'success' })
        this.loadMine()
      })
      .catch((e) => wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' }))
  },

  applyPreset(e) {
    const p = this.data.myPresets.find((x) => x.id === e.currentTarget.dataset.id)
    if (!p) return
    this.setData({ style: Object.assign({}, DEFAULT_STYLE, p.style || {}) })
    this.render()
    wx.showToast({ title: '已套用「' + p.name + '」', icon: 'none' })
  },

  removePreset(e) {
    const id = e.currentTarget.dataset.id
    styleApi
      .deletePreset(id)
      .then(() => this.setData({ myPresets: this.data.myPresets.filter((x) => x.id !== id) }))
      .catch(() => wx.showToast({ title: '删除失败', icon: 'none' }))
  },

  // ---------- 完成:样式带回来源页 ----------
  done() {
    const app = getApp()
    app.beautifyResult = {
      payload: this.payload,
      style: this.data.style,
      logoLocal: this.logoLocal || '',
      bgLocal: this.bgLocal || '',
    }
    wx.navigateBack()
  },
})
