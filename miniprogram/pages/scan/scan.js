const history = require('../../utils/history')
const { getShare, askAi } = require('../../api/share')
const { BASE_URL } = require('../../config/index')

const TYPE_LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片', phone: '电话',
  sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

function extractShareCode(text) {
  const m = /(?:https?:\/\/)?qr\.5945\.top\/share\/([A-Za-z0-9]+)/i.exec(text || '')
  return m ? m[1] : null
}

Page({
  data: {
    result: '',
    isUrl: false,
    liveMeta: null,
    aiQuestion: '',
    aiAnswer: '',
    aiBusy: false,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 })
    }
  },

  /** 从转发链接进入: ?code=xxx 直达该活码内容 */
  onLoad(options) {
    if (options && options.code) {
      this.setData({ result: 'https://qr.5945.top/share/' + options.code, isUrl: true })
      this.resolveLive(options.code)
    }
  },

  /** 转发给朋友: 扫到自家活码时转发直达内容, 否则转发小程序首页 */
  onShareAppMessage() {
    const meta = this.data.liveMeta
    if (meta && meta.shareCode) {
      return require('../../utils/share').makeShare({
        title: (meta.title ? meta.title + ' · ' : '') + '码力活码',
        path: '/pages/scan/scan?code=' + meta.shareCode,
      })
    }
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return this.onShareAppMessage()
  },

  handleScan() {
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode', 'barCode'],
      success: (res) => {
        const r = res.result || ''
        this.setData({ result: r, isUrl: /^https?:\/\//i.test(r), liveMeta: null, aiQuestion: '', aiAnswer: '' })

        const shareCode = extractShareCode(r)
        if (shareCode) {
          this.resolveLive(shareCode)
        } else {
          history.add({ kind: 'raw', text: r })
        }
      },
      fail: () => {}, // 用户取消,不提示
    })
  },

  /** 识别自家活码:拉取元信息展示 + 记入历史 */
  resolveLive(shareCode) {
    getShare(shareCode)
      .then((code) => {
        const meta = {
          shareCode,
          aiReady: !!code.aiReady,
          title: code.title,
          typeLabel: TYPE_LABELS[code.type] || code.type,
          scanCount: code.scanCount,
          files: [],
        }
        if (code.type === 'file') {
          const list = code.content && Array.isArray(code.content.files) ? code.content.files : []
          meta.files = (list.length ? list : code.fileUrl ? [{ url: code.fileUrl, name: code.fileName || '文件', size: code.fileSize || 0 }] : []).map((f) => ({
            url: /^https?:\/\//i.test(f.url) ? f.url : BASE_URL + f.url,
            name: f.name || '文件',
            size: f.size || 0,
          }))
        }
        // 图文码:取首段文本和首图做摘要
        if (code.type === 'page' && code.content && Array.isArray(code.content.blocks)) {
          const texts = code.content.blocks
            .filter((b) => b.type === 'text' || b.type === 'heading')
            .map((b) => b.text)
            .filter(Boolean)
          if (texts.length) meta.descText = texts.slice(0, 3).join(' · ')
          const img = code.content.blocks.find((b) => b.type === 'image' && b.url)
          if (img) meta.coverUrl = img.url
        }
        if (code.type === 'file') meta.descText = code.fileName || ''
        this.setData({ liveMeta: meta })
        history.add({
          kind: 'live',
          shareCode,
          title: meta.title || meta.typeLabel + '码',
          typeLabel: meta.typeLabel,
          scanCount: meta.scanCount,
        })
      })
      .catch(() => {
        // 解析失败(码已删/网络问题)仍记原始结果
        history.add({ kind: 'raw', text: this.data.result })
      })
  },

  copyResult() {
    wx.setClipboardData({
      data: this.data.result,
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
    })
  },

  previewFile(e) {
    const url = e.currentTarget.dataset.url
    const name = e.currentTarget.dataset.name || '文件'
    this.fetchFile(url, name, false)
  },

  downloadFile(e) {
    const url = e.currentTarget.dataset.url
    const name = e.currentTarget.dataset.name || '文件'
    this.fetchFile(url, name, true)
  },

  fetchFile(url, name, saveAfterPreview) {
    wx.showLoading({ title: '打开文件', mask: true })
    wx.downloadFile({
      url,
      success: (res) => {
        wx.hideLoading()
        if (res.statusCode !== 200) {
          wx.showToast({ title: '文件打开失败', icon: 'none' })
          return
        }
        const ext = String(name).toLowerCase().split('.').pop() || ''
        if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic'].indexOf(ext) >= 0) {
          wx.previewImage({ current: res.tempFilePath, urls: [res.tempFilePath] })
          return
        }
        wx.openDocument({
          filePath: res.tempFilePath,
          showMenu: true,
          fileType: ext || undefined,
          success: () => {
            if (saveAfterPreview) wx.showToast({ title: '已打开,可在文件预览中保存', icon: 'none' })
          },
          fail: () => wx.showToast({ title: '当前文件类型暂不支持预览', icon: 'none' }),
        })
      },
      fail: () => {
        wx.hideLoading()
        wx.showToast({ title: '文件下载失败', icon: 'none' })
      },
    })
  },

  onAskInput(e) {
    this.setData({ aiQuestion: e.detail.value })
  },

  /** AI 问答: 就扫到的活码内容提问 */
  askAI() {
    const q = (this.data.aiQuestion || '').trim()
    const code = this.data.liveMeta && this.data.liveMeta.shareCode
    if (!q || !code || this.data.aiBusy) return
    this.setData({ aiBusy: true, aiAnswer: '' })
    askAi(code, q)
      .then((d) => this.setData({ aiAnswer: (d && d.answer) || '(空回答)' }))
      .catch((e) => {
        const msg = e && e.statusCode === 404 ? 'AI 功能未开启' : (e && e.message) || '提问失败'
        wx.showToast({ title: msg, icon: 'none' })
      })
      .then(() => this.setData({ aiBusy: false }))
  },

  goHistory() {
    wx.navigateTo({ url: '/pages/history/history' })
  },
})
