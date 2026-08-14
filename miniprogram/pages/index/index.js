const { buildPayload } = require('../../utils/payload')
const { drawQR, getCanvasNode } = require('../../utils/qr-canvas')
const { createCode } = require('../../api/codes')
const { uploadFile } = require('../../api/upload')
const { isLoggedIn } = require('../../utils/auth')
const { request } = require('../../utils/request')
const { shareUrl } = require('../../config/index')

const TYPES = [
  { key: 'text', label: '文本' },
  { key: 'url', label: '网址' },
  { key: 'wifi', label: 'WiFi' },
  { key: 'vcard', label: '名片' },
  { key: 'phone', label: '电话' },
  { key: 'sms', label: '短信' },
  { key: 'email', label: '邮箱' },
  { key: 'file', label: '文件' },
]

function defaultContent() {
  return {
    type: 'url',
    text: '',
    url: '',
    wifi: { ssid: '', password: '', encryption: 'WPA', hidden: false },
    vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' },
    phone: '',
    smsNumber: '',
    smsMessage: '',
    emailTo: '',
    emailSubject: '',
    emailBody: '',
  }
}

Page({
  data: {
    types: TYPES,
    fgColors: ['#1a1a2e', '#2c7be5', '#c92a2a', '#2f9e44', '#f59f00', '#7048e8'],
    ecLevels: ['L', 'M', 'Q', 'H'],
    wifiEnc: ['WPA', 'WEP', 'nopass'],
    type: 'url',
    content: defaultContent(),
    style: { fgColor: '#1a1a2e', bgColor: '#ffffff', margin: 2, ecLevel: 'M' },
    hasCode: false,
    savedShareCode: '',
    fileMeta: null,
  },

  selectType(e) {
    const key = e.currentTarget.dataset.key
    this.setData({
      type: key,
      'content.type': key,
      hasCode: false,
      savedShareCode: '',
      fileMeta: null,
    })
    if (key !== 'file') this.computeAndRender()
  },

  onInput(e) {
    this.setData({ ['content.' + e.currentTarget.dataset.path]: e.detail.value })
    this.computeAndRender()
  },

  setWifiEnc(e) {
    this.setData({ 'content.wifi.encryption': e.currentTarget.dataset.enc })
    this.computeAndRender()
  },

  setFg(e) {
    this.setData({ 'style.fgColor': e.currentTarget.dataset.c })
    this.computeAndRender()
  },

  setEc(e) {
    this.setData({ 'style.ecLevel': e.currentTarget.dataset.e })
    this.computeAndRender()
  },

  computeAndRender() {
    if (this.data.type === 'file') return
    const payload = buildPayload(this.data.content)
    if (!payload) {
      this.setData({ hasCode: false })
      return
    }
    this.render(payload)
  },

  render(payload) {
    getCanvasNode(this, '#qrCanvas')
      .then((res) => {
        const s = this.data.style
        drawQR(res.node, {
          text: payload,
          size: 600,
          margin: s.margin,
          fgColor: s.fgColor,
          bgColor: s.bgColor,
          ecLevel: s.ecLevel,
        })
        this.setData({ hasCode: true })
      })
      .catch(() => {})
  },

  saveImage() {
    if (!this.data.hasCode) return
    getCanvasNode(this, '#qrCanvas').then((res) => {
      wx.canvasToTempFilePath({
        canvas: res.node,
        success: (r) => {
          wx.saveImageToPhotosAlbum({
            filePath: r.tempFilePath,
            success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
            fail: (err) => {
              const msg = String(err.errMsg || '')
              if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
                wx.showModal({
                  title: '需要相册权限',
                  content: '请在设置中开启"保存到相册"权限',
                  confirmText: '去设置',
                  success: (m) => {
                    if (m.confirm) wx.openSetting()
                  },
                })
              }
            },
          })
        },
      })
    })
  },

  saveToCloud() {
    if (!isLoggedIn()) {
      wx.showModal({
        title: '需要登录',
        content: '存为活码后可在「我的」中管理与查看扫码统计',
        confirmText: '去登录',
        success: (r) => {
          if (r.confirm) wx.navigateTo({ url: '/pages/login/login' })
        },
      })
      return
    }
    if (this.data.type === 'file') {
      this.uploadAndSave()
      return
    }
    const payload = buildPayload(this.data.content)
    if (!payload) {
      wx.showToast({ title: '请先填写内容', icon: 'none' })
      return
    }

    // 内容安全预检(独立接口,不阻断 H5)
    wx.showLoading({ title: '检测中', mask: true })
    request({ url: '/api/wx/check-content', method: 'POST', data: { content: payload } })
      .catch(() => ({ suggest: 'pass' }))
      .then((r) => {
        if (r.suggest === 'risk') {
          wx.hideLoading()
          wx.showToast({ title: '内容含违规信息', icon: 'none' })
          return
        }
        wx.showLoading({ title: '保存中', mask: true })
        createCode({ type: this.data.type, content: this.data.content, style: this.data.style })
          .then((code) => {
            wx.hideLoading()
            this.setData({ savedShareCode: code.shareCode })
            wx.showToast({ title: '已存为活码', icon: 'success' })
          })
          .catch((e) => {
            wx.hideLoading()
            wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
          })
      })
  },

  chooseFile() {
    wx.chooseMessageFile({
      count: 1,
      success: (res) => {
        const f = res.tempFiles[0]
        this.setData({ fileMeta: { path: f.path, fileName: f.name, fileSize: f.size } })
      },
    })
  },

  uploadAndSave() {
    const meta = this.data.fileMeta
    if (!meta) {
      wx.showToast({ title: '请先选择文件', icon: 'none' })
      return
    }
    wx.showLoading({ title: '上传中', mask: true })
    uploadFile(meta.path)
      .then((up) => {
        wx.showLoading({ title: '保存中', mask: true })
        return createCode({
          type: 'file',
          title: meta.fileName,
          fileUrl: up.fileUrl,
          fileName: up.fileName,
          fileSize: up.fileSize,
          style: this.data.style,
        })
      })
      .then((code) => {
        wx.hideLoading()
        this.setData({ savedShareCode: code.shareCode })
        // file 类型二维码内容 = 分享落地页 URL
        this.render(shareUrl(code.shareCode))
        wx.showToast({ title: '已存为活码', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '失败', icon: 'none' })
      })
  },
})
