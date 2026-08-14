// 扫码历史 + 收藏(纯本地存储,不上传)
const KEY = 'qr-studio-scan-history'
const MAX = 50

function load() {
  return wx.getStorageSync(KEY) || []
}

function save(list) {
  wx.setStorageSync(KEY, list)
}

/** 新增一条记录;同内容去重(置顶更新时间) */
function add(entry) {
  const list = load()
  const dedupeKey = entry.shareCode || entry.text
  const idx = list.findIndex((x) => (x.shareCode || x.text) === dedupeKey)
  if (idx >= 0) {
    const old = list[idx]
    list.splice(idx, 1)
    list.unshift(Object.assign(old, entry, { ts: Date.now() }))
  } else {
    list.unshift(Object.assign({ ts: Date.now(), fav: false }, entry))
  }
  if (list.length > MAX) list.length = MAX
  save(list)
}

function toggleFav(idx) {
  const list = load()
  if (list[idx]) {
    list[idx].fav = !list[idx].fav
    save(list)
  }
  return list
}

function remove(idx) {
  const list = load()
  list.splice(idx, 1)
  save(list)
  return list
}

function clear() {
  save([])
}

module.exports = { load, add, toggleFav, remove, clear }
