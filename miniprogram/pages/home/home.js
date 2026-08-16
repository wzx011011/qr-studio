const history = require('../../utils/history')
const { listCodes } = require('../../api/codes')
const { isLoggedIn } = require('../../utils/auth')
const workApi = require('../../api/work')
const { shareUrl } = require('../../config/index')

const FUNCS = [
  { key: 'intro', icon: '🧩', label: '平台功能', color: 'c-blue' },
  { key: 'cases', icon: '💡', label: '案例体验', color: 'c-orange' },
  { key: 'price', icon: '💎', label: '价格方案', color: 'c-gold' },
  { key: 'help', icon: '🛎️', label: '服务支持', color: 'c-cyan' },
]

const SCENES = [
  { icon: '🔧', label: '设备巡检', tplId: 'form-device' },
  { icon: '🛍️', label: '商品介绍', tplId: 'goods-show' },
  { icon: '📝', label: '签到报名', tplId: 'form-signin' },
  { icon: '🚧', label: '区域巡查', tplId: 'form-area' },
  { icon: '📣', label: '业务宣传', tplId: 'page-intro' },
  { icon: '📋', label: '信息收集', tplId: 'form-survey' },
  { icon: '👥', label: '人员管理', tplId: 'form-staff' },
  { icon: '📢', label: '公告通知', tplId: 'text-notice' },
]

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n) => (n < 10 ? '0' + n : n)
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

Page({
  data: {
    funcs: FUNCS,
    scenes: SCENES,
    subtab: 'scan',
    scanItems: [],
    createdItems: [],
    favItems: [],
    filledItems: [],
    filledLoaded: false,
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
    this.refresh()
  },

  refresh() {
    // 扫过的码 / 收藏的码(本地为底,登录则云端合并)
    const done = (items) => {
      const list = (items || history.load()).map((x) => ({
        key: history.keyOf(x),
        title: x.title || x.typeLabel || (x.text || '').slice(0, 18) || '扫码记录',
        typeLabel: x.typeLabel || '扫码',
        isLive: !!x.shareCode,
        text: x.text || '',
        shareCode: x.shareCode || '',
        fav: !!x.fav,
        time: fmtTime(x.ts),
      }))
      this.setData({
        scanItems: list,
        favItems: list.filter((x) => x.fav),
      })
    }
    if (isLoggedIn()) {
      history.syncWithCloud().then((items) => done(items))
    }
    done()

    // 创建的码
    if (isLoggedIn()) {
      listCodes()
        .then((codes) => {
          this.setData({
            createdItems: codes.map((c) => ({
              id: c.id,
              title: c.title || c.shareCode,
              typeLabel: c.type === 'form' ? '表单' : c.type === 'page' ? '图文' : '活码',
              scanCount: c.scanCount || 0,
              time: fmtTime((c.createdAt || 0) * 1000),
            })),
          })
        })
        .catch(() => {})
    }
  },

  // ---------- 顶部入口 ----------
  openSearch() {
    wx.navigateTo({ url: '/pages/search/search' })
  },

  openAi() {
    wx.navigateTo({ url: '/pages/ai/ai' })
  },

  onFunc(e) {
    const key = e.currentTarget.dataset.key
    if (key === 'intro') wx.navigateTo({ url: '/pages/intro/intro' })
    else if (key === 'cases') this.gotoCat('推荐')
    else if (key === 'price') wx.navigateTo({ url: '/pages/price/price' })
    else if (key === 'help') wx.navigateTo({ url: '/pages/help/help' })
  },

  // ---------- 场景方案 ----------
  onScene(e) {
    const tplId = e.currentTarget.dataset.tpl
    const app = getApp()
    app.pendingRequest = { tplId }
    wx.switchTab({ url: '/pages/index/index' })
  },

  gotoCat(e) {
    const cat = e.currentTarget.dataset.cat || '推荐'
    const app = getApp()
    app.pendingRequest = { cat }
    wx.switchTab({ url: '/pages/index/index' })
  },

  openAllCats() {
    wx.navigateTo({ url: '/pages/categories/categories' })
  },

  // ---------- 扫过的码 4 子标签 ----------
  setSubtab(e) {
    const key = e.currentTarget.dataset.k
    this.setData({ subtab: key })
    if (key === 'filled' && !this.data.filledLoaded && isLoggedIn()) {
      workApi
        .filledRecords()
        .then((d) => {
          this.setData({
            filledLoaded: true,
            filledItems: (d.records || []).map((r) => {
              const fieldMap = {}
              ;(r.fields || []).forEach((f) => (fieldMap[f.id] = f.label))
              const summary = Object.entries(r.data || {})
                .filter(([, v]) => v)
                .map(([k, v]) => (fieldMap[k] || k) + ':' + String(v))
                .join(' ')
                .slice(0, 30)
              return {
                id: r.id,
                title: r.codeTitle || '表单',
                status: r.status,
                summary,
                time: fmtTime((r.createdAt || 0) * 1000),
              }
            }),
          })
        })
        .catch(() => {})
    }
  },

  // ---------- 列表项操作 ----------
  onScanItem(e) {
    const item = this.data.scanItems.find((x) => x.key === e.currentTarget.dataset.key)
    if (!item) return
    const text = item.shareCode ? shareUrl(item.shareCode) : item.text
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '内容已复制', icon: 'none' }) })
  },

  onScanItemMore(e) {
    const key = e.currentTarget.dataset.key
    const idx = history.indexOfKey(key)
    const item = this.data.scanItems.find((x) => x.key === key)
    if (!item) return
    const actions = [item.fav ? '取消收藏' : '收藏', '删除这条记录']
    wx.showActionSheet({
      itemList: actions,
      success: (r) => {
        if (r.tapIndex === 0) {
          history.toggleFavAt(idx)
          this.refresh()
        } else if (r.tapIndex === 1) {
          history.removeAt(idx)
          this.refresh()
        }
      },
    })
  },

  onCreatedItem(e) {
    wx.navigateTo({ url: '/pages/codes-stats/codes-stats?id=' + e.currentTarget.dataset.id })
  },

  onShareAppMessage() {
    return require('../../utils/share').makeShare()
  },
  onShareTimeline() {
    return require('../../utils/share').makeShare()
  },
})

