const tplLib = require('../../utils/templates')
const { listCodes } = require('../../api/codes')
const { isLoggedIn } = require('../../utils/auth')
const history = require('../../utils/history')

Page({
  data: {
    keyword: '',
    scope: 'tpl', // tpl | codes | history
    tplResults: [],
    codeResults: [],
    historyResults: [],
    searched: false,
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value, searched: false })
  },

  setScope(e) {
    this.setData({ scope: e.currentTarget.dataset.s })
    if (this.data.keyword) this.search()
  },

  doSearch() {
    const kw = this.data.keyword.trim()
    if (!kw) {
      wx.showToast({ title: '输入关键词', icon: 'none' })
      return
    }

    // 模板
    const tpls = tplLib.filterTemplates({ source: 'official', cat: '', keyword: kw, my: tplLib.listMy() })
    const useMap = tplLib.loadUse()
    this.setData({
      searched: true,
      tplResults: tpls.map((t) => ({ ...t, usage: tplLib.usageText(useMap[t.id] || 0) })),
    })

    // 我的活码
    if (isLoggedIn()) {
      listCodes()
        .then((codes) => {
          const lower = kw.toLowerCase()
          this.setData({
            codeResults: codes.filter(
              (c) =>
                (c.title || '').toLowerCase().indexOf(lower) >= 0 ||
                (c.shareCode || '').indexOf(lower) >= 0,
            ),
          })
        })
        .catch(() => this.setData({ codeResults: [] }))
    }

    // 扫码历史(标题/文本预览在 js 侧算好,wxml 不支持函数调用)
    const lower = kw.toLowerCase()
    this.setData({
      historyResults: history
        .load()
        .filter((x) => ((x.title || '') + (x.text || '')).toLowerCase().indexOf(lower) >= 0)
        .map((x) => ({ ...x, textPreview: (x.text || '').slice(0, 20) })),
    })
  },

  applyTpl(e) {
    const id = e.currentTarget.dataset.id
    const app = getApp()
    app.pendingRequest = { tplId: id }
    wx.switchTab({ url: '/pages/index/index' })
  },

  openCode(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },

  copyHistory(e) {
    const item = this.data.historyResults[e.currentTarget.dataset.idx]
    if (!item) return
    const text = item.shareCode ? require('../../config/index').shareUrl(item.shareCode) : item.text
    wx.setClipboardData({ data: text })
  },
})
