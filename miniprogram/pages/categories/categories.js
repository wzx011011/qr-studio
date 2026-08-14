const tplLib = require('../../utils/templates')

Page({
  data: {
    cats: [],
  },

  onLoad() {
    const useMap = tplLib.loadUse()
    this.setData({
      cats: tplLib.CATEGORIES.map((c) => {
        const count =
          c.key === '推荐'
            ? tplLib.TEMPLATES.filter((t) => t.recommend).length
            : tplLib.TEMPLATES.filter((t) => t.cat === c.key).length
        return { ...c, count }
      }),
    })
  },

  openCat(e) {
    const key = e.currentTarget.dataset.key
    if (key === '推荐') {
      wx.navigateBack()
      return
    }
    const app = getApp()
    app.pendingRequest = { cat: key }
    wx.switchTab({ url: '/pages/index/index' })
  },
})
