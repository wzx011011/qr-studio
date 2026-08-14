const { request } = require('../utils/request')

// 云端扫码历史(登录后可用;与本地存储双轨,见 utils/history.js)
module.exports = {
  list: () => request({ url: '/api/history' }).then((d) => d.items || []),

  /** upsert:按 shareCode/text 去重,命中刷新置顶并保留收藏 */
  upsert: (entry) => request({ url: '/api/history', method: 'POST', data: entry }).then((d) => d.item),

  setFav: (id, fav) =>
    request({ url: '/api/history/' + id, method: 'PATCH', data: { fav } }),

  remove: (id) => request({ url: '/api/history/' + id, method: 'DELETE' }),

  clear: () => request({ url: '/api/history', method: 'DELETE' }),
}
