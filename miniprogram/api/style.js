const { request } = require('../utils/request')

// 样式存账号:保存/套用/删除(草料「保存的自定义样式可存到账号」)
module.exports = {
  listPresets: () => request({ url: '/api/style-presets' }).then((d) => d.presets),

  savePreset: (name, style) =>
    request({ url: '/api/style-presets', method: 'POST', data: { name, style } }).then((d) => d.preset),

  deletePreset: (id) => request({ url: '/api/style-presets/' + id, method: 'DELETE' }),
}
