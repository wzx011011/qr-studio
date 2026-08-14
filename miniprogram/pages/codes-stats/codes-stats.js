const { getStats } = require('../../api/codes')
const workApi = require('../../api/work')

Page({
  data: {
    loading: true,
    stats: { total: 0, daily: [], device: { mobile: 0, pc: 0 } },
    subbed: false,
  },

  onLoad(q) {
    this.codeId = q.id
    getStats(q.id)
      .then((stats) => {
        this.setData({ loading: false, stats })
        // 等待 canvas 节点渲染后再绘制
        setTimeout(() => this.drawTrend(stats.daily || []), 50)
      })
      .catch((e) => {
        this.setData({ loading: false })
        wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' })
      })
    workApi
      .subIds()
      .then((ids) => this.setData({ subbed: ids.indexOf(q.id) >= 0 }))
      .catch(() => {})
  },

  // 订阅/取消订阅(我订阅的码)
  toggleSub() {
    const id = this.codeId
    const subbed = this.data.subbed
    const op = subbed ? workApi.unsubscribe(id) : workApi.subscribe({ codeId: id })
    op
      .then(() => {
        this.setData({ subbed: !subbed })
        wx.showToast({ title: subbed ? '已取消订阅' : '已订阅', icon: 'success' })
      })
      .catch((e) => wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none' }))
  },

  drawTrend(daily) {
    wx.createSelectorQuery()
      .in(this)
      .select('#trendCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return
        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
        const dpr = info.pixelRatio
        const w = res[0].width
        const h = res[0].height
        canvas.width = w * dpr
        canvas.height = h * dpr
        ctx.scale(dpr, dpr)
        ctx.clearRect(0, 0, w, h)

        const data = daily.map((d) => d.c)
        const n = data.length
        if (n === 0) {
          ctx.fillStyle = '#bbb'
          ctx.font = '13px sans-serif'
          ctx.fillText('暂无数据', w / 2 - 26, h / 2)
          return
        }
        const max = Math.max(1, ...data)
        const pad = 18
        const stepX = n === 1 ? 0 : (w - pad * 2) / (n - 1)

        // 折线
        ctx.strokeStyle = '#1a1a2e'
        ctx.lineWidth = 2
        ctx.beginPath()
        data.forEach((c, i) => {
          const x = pad + stepX * i
          const y = h - pad - (c / max) * (h - pad * 2)
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        })
        ctx.stroke()

        // 渐变填充
        ctx.lineTo(pad + stepX * (n - 1), h - pad)
        ctx.lineTo(pad, h - pad)
        ctx.closePath()
        ctx.fillStyle = 'rgba(26,26,46,0.08)'
        ctx.fill()
      })
  },
})
