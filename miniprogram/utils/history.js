// 扫码历史 + 收藏:本地存储为底座,登录后与云端双轨同步。
// 策略:本地永远即时写(离线可用);云端 fire-and-forget 镜像;
//      历史页展示时若已登录,拉云端并把本地独有的条目补推上去(云端为准合并)。
const store = require('./store')
const cloud = require('../api/history')

const KEY = 'qr-studio-scan-history'
const MAX = 50

const keyOf = (x) => x.shareCode || x.text

function load() {
  return wx.getStorageSync(KEY) || []
}

function save(list) {
  wx.setStorageSync(KEY, list)
}

/** 新增一条;同内容去重(置顶更新时间)。登录则镜像到云端。 */
function add(entry) {
  const list = load()
  const k = keyOf(entry)
  const idx = list.findIndex((x) => keyOf(x) === k)
  if (idx >= 0) {
    const old = list[idx]
    list.splice(idx, 1)
    list.unshift(Object.assign(old, entry, { ts: Date.now() }))
  } else {
    list.unshift(Object.assign({ ts: Date.now(), fav: false }, entry))
  }
  if (list.length > MAX) list.length = MAX
  save(list)
  mirror(entry)
  return list
}

function mirror(entry) {
  if (!store.getToken()) return
  cloud
    .upsert({
      kind: entry.kind,
      shareCode: entry.shareCode,
      title: entry.title,
      typeLabel: entry.typeLabel,
      text: entry.text,
      scanCount: entry.scanCount,
    })
    .catch(() => {})
}

/** 本地按下标操作(页面通过 keyOf 定位下标) */
function toggleFavAt(idx) {
  const list = load()
  if (list[idx]) {
    list[idx].fav = !list[idx].fav
    save(list)
  }
  return list
}

function removeAt(idx) {
  const list = load()
  list.splice(idx, 1)
  save(list)
  return list
}

function clear() {
  save([])
}

function indexOfKey(k) {
  return load().findIndex((x) => keyOf(x) === k)
}

/**
 * 云端同步(登录态调用):
 * 拉云端列表 → 本地独有条目逐条补推 → 返回合并结果(云端为准,本地收藏合并进去)。
 * 返回条目带 cloudId,供后续云端操作;失败返回 null(调用方回退本地展示)。
 */
async function syncWithCloud() {
  if (!store.getToken()) return null
  try {
    const items = await cloud.list()
    const cloudKeys = {}
    items.forEach((it) => {
      cloudKeys[keyOf(it)] = it
    })
    // 本地独有 → 补推;本地收藏 → 并入云端
    const local = load()
    for (const x of local) {
      const k = keyOf(x)
      if (!cloudKeys[k]) {
        const created = await cloud.upsert({
          kind: x.kind,
          shareCode: x.shareCode,
          title: x.title,
          typeLabel: x.typeLabel,
          text: x.text,
          scanCount: x.scanCount,
          fav: !!x.fav,
        })
        cloudKeys[k] = created
        items.unshift(created)
      } else if (x.fav && !cloudKeys[k].fav) {
        await cloud.setFav(cloudKeys[k].id, true)
        cloudKeys[k].fav = true
      }
    }
    // 云端为准回写本地(保持离线一致)
    save(
      items.slice(0, MAX).map((it) => ({
        kind: it.kind,
        shareCode: it.shareCode,
        title: it.title,
        typeLabel: it.typeLabel,
        text: it.text,
        scanCount: it.scanCount,
        fav: !!it.fav,
        ts: it.createdAt * 1000,
      })),
    )
    return items
  } catch (e) {
    return null
  }
}

module.exports = {
  load,
  add,
  toggleFavAt,
  removeAt,
  clear,
  indexOfKey,
  keyOf,
  syncWithCloud,
}
