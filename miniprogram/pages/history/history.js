const history = require('../../utils/history')
const { getShare } = require('../../api/share')
const { shareUrl } = require('../../config/index')

const TYPE_LABELS = {
  text: '文本', url: '网址', wifi: 'WiFi', vcard: '名片', phone: '电话',
  sms: '短信', email: '邮箱', file: '文件', form: '表单', page: '图文',
}

function decorate(list) {
  return list.map((x) =>
    Object.assign({}, x, {
      tsText: new Date(x.ts).toLocaleString(),
      typeLabel: x.typeLabel || TYPE_LABELS[x.type] || '',
    }),
  )
}

Page({
  data: {
    tab: 'all',
    all: [],
    favList: [],
    shown: [],
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const all = decorate(history.load())
    const favList = all.filter((x) => x.fav)
    this.setData({
      all,
      favList,
      shown: this.data.tab === 'fav' ? favList : all,
    })
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ tab, shown: tab === 'fav' ? this.data.favList : this.data.all })
  },

  toggleFav(e) {
    const idx = e.currentTarget.dataset.idx
    history.toggleFav(idx)
    this.refresh()
  },

  removeItem(e) {
    const idx = e.currentTarget.dataset.idx
    history.remove(idx)
    this.refresh()
  },

  clearAll() {
    wx.showModal({
      title: '清空历史',
      content: '将删除全部扫码历史(含收藏标记),确认?',
      confirmColor: '#c92a2a',
      success: (r) => {
        if (r.confirm) {
          history.clear()
          this.refresh()
        }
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
