const { listCodes, deleteCode } = require('../../api/codes')
const { isLoggedIn } = require('../../utils/auth')
const { shareUrl } = require('../../config/index')

const LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片',
  phone: '电话', sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

const TYPE_ICONS = {
  text: ['📝', 'c-gray'], url: ['🔗', 'c-blue'], wifi: ['📶', 'c-green'], vcard: ['👤', 'c-orange'],
  phone: ['☎️', 'c-blue'], sms: ['💬', 'c-green'], email: ['✉️', 'c-orange'], file: ['📄', 'c-gray'],
  form: ['📋', 'c-purple'], page: ['📰', 'c-purple'],
}

function fmtTime(ts) {
  const d = new Date(ts * 1000)
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate()
}

Page({
  data: {
    logged: false,
    loading: false,
    codes: [],
    labels: LABELS,
    filter: '',
  },

  onLoad(options) {
    if (options && options.filter === 'mine') {
      this.setData({ filter: 'mine' })
      wx.setNavigationBarTitle({ title: '我负责的码' })
    }
  },

  onShow() {
    const logged = isLoggedIn()
    this.setData({ logged })
    if (logged) this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  load() {
    this.setData({ loading: true })
    return listCodes()
      .then((codes) => {
        codes.forEach((c) => {
          c.createdAtText = fmtTime(c.createdAt)
          const ic = TYPE_ICONS[c.type] || ['🏷️', 'c-gray']
          c.icon = ic[0]
          c.iconColor = ic[1]
        })
        if (this.data.filter === 'mine') codes = codes.filter((c) => c.isOwner)
        this.setData({ codes, loading: false })
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goCreate() {
    wx.switchTab({ url: '/pages/index/index' })
  },

  copyLink(e) {
    wx.setClipboardData({
      data: shareUrl(e.currentTarget.dataset.code),
      success: () => wx.showToast({ title: '链接已复制', icon: 'success' }),
    })
  },

  goStats(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },

  goBoard() {
    wx.navigateTo({ url: '/pages/stats-board/stats-board' })
  },

  goRecords(e) {
    wx.navigateTo({ url: '/pages/records/records?id=' + e.currentTarget.dataset.id })
  },

  goEdit(e) {
    wx.navigateTo({ url: '/pages/codes-edit/codes-edit?id=' + e.currentTarget.dataset.id })
  },

  del(e) {
    const { id, idx } = e.currentTarget.dataset
    wx.showModal({
      title: '删除活码',
      content: '删除后不可恢复,确认删除?',
      confirmColor: '#c92a2a',
      success: (r) => {
        if (!r.confirm) return
        deleteCode(id)
          .then(() => {
            const codes = this.data.codes
            codes.splice(idx, 1)
            this.setData({ codes })
            wx.showToast({ title: '已删除', icon: 'success' })
          })
          .catch((e2) =>
            wx.showToast({ title: (e2 && e2.message) || '删除失败', icon: 'none' }),
          )
      },
    })
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

