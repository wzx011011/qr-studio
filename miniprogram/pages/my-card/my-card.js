const { drawQR, getCanvasNode } = require('../../utils/qr-canvas')
const { buildPayload } = require('../../utils/payload')
const { createCode } = require('../../api/codes')
const { isLoggedIn } = require('../../utils/auth')

Page({
  data: {
    vcard: { name: '', org: '', title: '', phone: '', email: '', url: '', address: '' },
    hasCode: false,
    savedUrl: '',
  },

  onInput(e) {
    this.setData({ ['vcard.' + e.currentTarget.dataset.f]: e.detail.value })
    this.renderLocal()
  },

  renderLocal() {
    const payload = buildPayload({ type: 'vcard', vcard: this.data.vcard })
    if (!payload) {
      this.setData({ hasCode: false })
      return
    }
    getCanvasNode(this, '#cardCanvas').then((res) => {
      drawQR(res.node, { text: payload, size: 600, margin: 2, fgColor: '#07c160', bgColor: '#ffffff', ecLevel: 'M' })
      this.setData({ hasCode: true })
    }).catch(() => {})
  },

  saveImage() {
    if (!this.data.hasCode) return
    getCanvasNode(this, '#cardCanvas').then((res) => {
      wx.canvasToTempFilePath({
        canvas: res.node,
        success: (r) => {
          wx.saveImageToPhotosAlbum({
            filePath: r.tempFilePath,
            success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
          })
        },
      })
    })
  },

  saveLive() {
    if (!isLoggedIn()) {
      wx.showModal({
        title: '需要登录',
        content: '登录后可把名片存为活码',
        confirmText: '去登录',
        success: (r) => r.confirm && wx.navigateTo({ url: '/pages/login/login' }),
      })
      return
    }
    const v = this.data.vcard
    if (!v.name && !v.phone) {
      wx.showToast({ title: '至少填写姓名或电话', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中', mask: true })
    createCode({ type: 'vcard', title: (v.name || '名片'), content: { type: 'vcard', vcard: v } })
      .then((code) => {
        wx.hideLoading()
        const url = require('../../config/index').shareUrl(code.shareCode)
        this.setData({ savedUrl: url })
        getCanvasNode(this, '#cardCanvas').then((res) => {
          drawQR(res.node, { text: url, size: 600, margin: 2, fgColor: '#07c160', bgColor: '#ffffff', ecLevel: 'M' })
          this.setData({ hasCode: true })
        })
        wx.showToast({ title: '已存为活码', icon: 'success' })
      })
      .catch((e) => {
        wx.hideLoading()
        wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' })
      })
  },
})
