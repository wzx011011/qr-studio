const { STYLE_PRESETS } = require('../../utils/style-presets')
const { uploadFile } = require('../../api/upload')
const { BASE_URL } = require('../../config/index')

// 二维码样式编辑器:样式模板 / 码色 / 背景色 / 码点形状 / 定位框 / 定位点 / 容错 / Logo
// 只负责编辑,通过 change/preset/logo 事件把修改抛给宿主页面(页面合并进 style 并重绘)
Component({
  options: { styleIsolation: 'apply-shared' },

  properties: {
    qrStyle: { type: Object, value: {} },
  },

  data: {
    presets: STYLE_PRESETS,
    fgColors: ['#1a1a2e', '#1e3a8a', '#2563eb', '#0891b2', '#059669', '#2f9e44', '#ea580c', '#dc2626', '#db2777', '#7c3aed', '#f59f00', '#78350f', '#f8fafc', '#ffffff'],
    bgColors: ['#ffffff', '#f9fafb', '#eff6ff', '#fff7ed', '#fffbeb', '#fdf2f8', '#fef3c7', '#0f172a'],
    dotTypes: [
      { v: 'square', l: '方形' },
      { v: 'rounded', l: '圆角' },
      { v: 'dots', l: '圆点' },
      { v: 'classy', l: '经典' },
      { v: 'classy-rounded', l: '花瓣' },
    ],
    cornerSquares: [
      { v: 'square', l: '方形' },
      { v: 'extra-rounded', l: '圆角' },
      { v: 'dot', l: '圆形' },
    ],
    cornerDots: [
      { v: 'square', l: '方形' },
      { v: 'dot', l: '圆形' },
    ],
    ecLevels: ['L', 'M', 'Q', 'H'],
    gradTypes: [
      { v: 'linear', l: '线性' },
      { v: 'radial', l: '径向' },
    ],
    gradColors: ['#0ea5e9', '#10b981', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#f59f00', '#059669', '#1a1a2e', '#f8fafc'],
    uploading: false,
  },

  methods: {
    emitPatch(patch) {
      this.triggerEvent('change', patch)
    },

    // ---------- 前景渐变 ----------
    toggleGradient(e) {
      const g = Object.assign({}, this.data.qrStyle.fgGradient || {}, { enabled: e.detail.value })
      this.emitPatch({ fgGradient: g })
    },

    setGradType(e) {
      const g = Object.assign({}, this.data.qrStyle.fgGradient || {}, { type: e.currentTarget.dataset.v })
      this.emitPatch({ fgGradient: g })
    },

    setGradFrom(e) {
      const g = Object.assign({}, this.data.qrStyle.fgGradient || {}, { from: e.currentTarget.dataset.c })
      this.emitPatch({ fgGradient: g })
    },

    setGradTo(e) {
      const g = Object.assign({}, this.data.qrStyle.fgGradient || {}, { to: e.currentTarget.dataset.c })
      this.emitPatch({ fgGradient: g })
    },

    // ---------- 定位角独立配色 ----------
    setCornerColor(e) {
      this.emitPatch({ cornerColor: e.currentTarget.dataset.c || null })
    },

    // ---------- 背景图 ----------
    chooseBgImage() {
      if (this.data.uploading) return
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['compressed'],
        success: (res) => {
          const f = res.tempFiles && res.tempFiles[0]
          if (!f) return
          this.setData({ uploading: true })
          uploadFile(f.tempFilePath)
            .then((r) => {
              this.setData({ uploading: false })
              this.triggerEvent('bgimage', { local: f.tempFilePath, url: BASE_URL + r.fileUrl })
            })
            .catch(() => {
              this.setData({ uploading: false })
              wx.showToast({ title: '背景图上传失败', icon: 'none' })
            })
        },
      })
    },

    removeBgImage() {
      this.emitPatch({ bgImage: '' })
    },

    // ---------- 码下文字标签 ----------
    onLabelText(e) {
      this.emitPatch({ labelText: e.detail.value })
    },

    onPreset(e) {
      const p = STYLE_PRESETS.find((x) => x.id === e.currentTarget.dataset.id)
      if (p) this.triggerEvent('preset', p.style)
    },

    setFg(e) {
      this.emitPatch({ fgColor: e.currentTarget.dataset.c })
    },

    setBg(e) {
      this.emitPatch({ bgColor: e.currentTarget.dataset.c })
    },

    setDot(e) {
      this.emitPatch({ dotType: e.currentTarget.dataset.v })
    },

    setCornerSquare(e) {
      this.emitPatch({ cornerSquareType: e.currentTarget.dataset.v })
    },

    setCornerDot(e) {
      this.emitPatch({ cornerDotType: e.currentTarget.dataset.v })
    },

    setEc(e) {
      this.emitPatch({ ecLevel: e.currentTarget.dataset.e })
    },

    onLogoSize(e) {
      this.emitPatch({ logoSize: e.detail.value / 100 })
    },

    chooseLogo() {
      if (this.data.uploading) return
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sizeType: ['compressed'],
        success: (res) => {
          const f = res.tempFiles && res.tempFiles[0]
          if (!f) return
          this.setData({ uploading: true })
          uploadFile(f.tempFilePath)
            .then((r) => {
              this.setData({ uploading: false })
              // local 供本机 canvas 立即绘制;url(绝对地址)存进 style.logo,H5 落地页/网页版可直接渲染
              this.triggerEvent('logo', { local: f.tempFilePath, url: BASE_URL + r.fileUrl })
            })
            .catch(() => {
              this.setData({ uploading: false })
              wx.showToast({ title: 'Logo 上传失败', icon: 'none' })
            })
        },
      })
    },

    removeLogo() {
      this.emitPatch({ logo: '' })
    },
  },
})
