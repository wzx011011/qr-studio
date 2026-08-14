const tplLib = require('../../utils/templates')
const { listCodes } = require('../../api/codes')
const { isLoggedIn } = require('../../utils/auth')
const history = require('../../utils/history')

// 简单智能推荐:分析最近生成/扫码的关键词与类型,推荐同场景模板
function analyze() {
  const fromHistory = history.load().slice(0, 20)
  const words = []
  fromHistory.forEach((x) => {
    if (x.title) words.push(x.title)
    if (x.typeLabel) words.push(x.typeLabel)
    if (x.text) words.push(String(x.text).slice(0, 24))
  })
  return words.join(' ')
}

function scoreTemplate(tpl, hint) {
  const lower = hint.toLowerCase()
  let score = tpl.recommend ? 1 : 0
  const text = (tpl.name + tpl.desc + tpl.cat).toLowerCase()
  for (const ch of hint) {
    if (ch !== ' ' && text.indexOf(ch) >= 0) score += 0.2
  }
  if (lower && text.indexOf(lower) >= 0) score += 5
  return score
}

Page({
  data: {
    hint: '',
    hot: [],
    mine: [],
    hasData: false,
  },

  onShow() {
    const hint = analyze()
    const useMap = tplLib.loadUse()
    const scored = tplLib.TEMPLATES.map((t) => ({ ...t, score: scoreTemplate(t, hint), usage: tplLib.usageText(useMap[t.id] || 0) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)

    this.setData({ hint, hot: scored, hasData: !!hint })

    if (isLoggedIn()) {
      listCodes()
        .then((codes) => {
          this.setData({
            mine: codes.slice(0, 6).map((c) => ({
              id: c.id,
              title: c.title || c.shareCode,
              scanCount: c.scanCount || 0,
            })),
          })
        })
        .catch(() => {})
    }
  },

  applyTpl(e) {
    const app = getApp()
    app.pendingRequest = { tplId: e.currentTarget.dataset.id }
    wx.switchTab({ url: '/pages/index/index' })
  },

  openCode(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },
})
