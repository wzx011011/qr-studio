/** 统一转发配置工厂 */
function makeShare(opt) {
  return {
    title: (opt && opt.title) || '码力 · 二维码生成与活码平台',
    path: (opt && opt.path) || '/pages/home/home',
    imageUrl: (opt && opt.imageUrl) || '',
  }
}
module.exports = { makeShare }
