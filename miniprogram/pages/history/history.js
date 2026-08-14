const history = require('../../utils/history')
const cloudApi = require('../../api/history')
const { getShare } = require('../../api/share')
const { shareUrl } = require('../../config/index')
const { isLoggedIn } = require('../../utils/auth')

const TYPE_LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片', phone: '电话',
  sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

/** 统一条目形状:本地 {kind,shareCode,title,typeLabel,text,fav,ts} / 云端多 cloudId */
function decorate(list, fromCloud) {
  return list.map((x) =>
    Object.assign({}, x, {
      cloudId: fromCloud ? x.id : '',
      fav: !!x.fav,
      tsText: new Date(fromCloud ? x.createdAt * 1000 : x.ts).toLocaleString(),
      typeLabel: x.typeLabel || TYPE_LABELS[x.type] || '',
    }),
  )
}

Page({
  data: {
    tab: 'all',
    logged: false,
    shown: [],
    syncing: false,
  },

  onShow() {
    this.refresh()
  },

  async refresh() {
    const logged = isLoggedIn()
    this.setData({ logged, syncing: logged })

    let items = null
    if (logged) {
      const cloudItems = await history.syncWithCloud()
      if (cloudItems) items = decorate(cloudItems, true)
    }
    if (!items) items = decorate(history.load(), false)

    this.setData({ syncing: false, all: items, favList: items.filter((x) => x.fav) })
    this.applyTab()
  },

  applyTab() {
    this.setData({ shown: this.data.tab === 'fav' ? this.data.favList : this.data.all })
  },

  switchTab(e) {
    this.setData({ tab: e.currentTarget.dataset.tab })
    this.applyTab()
  },

  toggleFav(e) {
    const idx = e.currentTarget.dataset.idx
    const item = this.data.shown[idx]
    if (!item) return
    // 本地即时生效
    const li = history.indexOfKey(history.keyOf(item))
    if (li >= 0) history.toggleFavAt(li)
    // 云端镜像:有 cloudId 直接 PATCH;没有则 upsert 全量(带新 fav)
    if (this.data.logged) {
      const p = item.cloudId
        ? cloudApi.setFav(item.cloudId, !item.fav)
        : cloudApi.upsert({
            kind: item.kind,
            shareCode: item.shareCode,
            title: item.title,
            typeLabel: item.typeLabel,
            text: item.text,
            scanCount: item.scanCount,
            fav: !item.fav,
          })
      p.catch(() => wx.showToast({ title: '云端同步失败', icon: 'none' }))
    }
    this.refreshSoft()
  },

  removeItem(e) {
    const idx = e.currentTarget.dataset.idx
    const item = this.data.shown[idx]
    if (!item) return
    const li = history.indexOfKey(history.keyOf(item))
    if (li >= 0) history.removeAt(li)
    if (this.data.logged && item.cloudId) {
      cloudApi.remove(item.cloudId).catch(() => {})
    }
    this.refreshSoft()
  },

  /** 不走云端重拉,只重读本地合并态(离线即时反馈) */
  refreshSoft() {
    const items = decorate(history.load(), false)
    // 保留 cloudId 标注(同步下次 onShow 会校准)
    const withId = items.map((x) =>
      Object.assign(x, { cloudId: this.findCloudId(x) }),
    )
    this.setData({ all: withId, favList: withId.filter((x) => x.fav) })
    this.applyTab()
  },

  findCloudId(item) {
    const prev = (this.data.all || []).find(
      (x) => history.keyOf(x) === history.keyOf(item),
    )
    return prev ? prev.cloudId : ''
  },

  clearAll() {
    wx.showModal({
      title: '清空历史',
      content: '将删除全部扫码历史(含收藏标记)' + (this.data.logged ? ',云端同步删除' : ''),
      confirmColor: '#c92a2a',
      success: (r) => {
        if (!r.confirm) return
        history.clear()
        if (this.data.logged) cloudApi.clear().catch(() => {})
        this.refreshSoft()
      },
    })
  },

  /** 点开条目:活码拉最新信息展示并给复制链接;普通内容直接复制 */
  openItem(e) {
    const idx = e.currentTarget.dataset.idx
    const item = this.data.shown[idx]
    if (!item) return

    if (item.kind === 'live') {
      getShare(item.shareCode)
        .then((code) => {
          wx.showModal({
            title: code.title || '活码',
            content:
              (TYPE_LABELS[code.type] || code.type) +
              ' · 已扫码 ' + code.scanCount + ' 次\n链接已复制,可在浏览器打开',
            showCancel: false,
            confirmText: '好的',
            success: () => {
              wx.setClipboardData({ data: shareUrl(item.shareCode) })
            },
          })
        })
        .catch(() => wx.showToast({ title: '该码可能已删除', icon: 'none' }))
    } else {
      wx.setClipboardData({
        data: item.text,
        success: () => wx.showToast({ title: '内容已复制', icon: 'success' }),
      })
    }
  },
})
