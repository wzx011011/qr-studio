const qrcode = require('qrcode-generator')

// 默认 stringToBytes 按 charCode 截断,中文会变乱码 —— 切到库内置 UTF-8 编码
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']

/**
 * 在 canvas 2d 节点上绘制二维码(方形码点,一期不支持 Logo/圆点)。
 * @param {Object} canvas SelectorQuery 获取的 canvas node
 * @param {Object} opts { text, size, margin, fgColor, bgColor, ecLevel }
 */
function drawQR(canvas, opts) {
  opts = opts || {}
  const text = opts.text || ' '
  const size = opts.size || 280
  const margin = opts.margin == null ? 2 : opts.margin
  const fgColor = opts.fgColor || '#1a1a2e'
  const bgColor = opts.bgColor || '#ffffff'
  const ecLevel = opts.ecLevel || 'M'

  const qr = qrcode(0, ecLevel)
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()

  const ctx = canvas.getContext('2d')
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const dpr = info.pixelRatio
  canvas.width = size * dpr
  canvas.height = size * dpr
  ctx.scale(dpr, dpr)

  // 背景
  ctx.fillStyle = bgColor
  ctx.fillRect(0, 0, size, size)

  // 码点(+0.5 消除格子间细分缝隙)
  const cell = size / (count + margin * 2)
  ctx.fillStyle = fgColor
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell + 0.5, cell + 0.5)
      }
    }
  }
}

/** 获取页面内的 canvas 2d 节点 */
function getCanvasNode(page, selector) {
  return new Promise((resolve, reject) => {
    wx.createSelectorQuery()
      .in(page)
      .select(selector)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (res && res[0] && res[0].node) resolve(res[0])
        else reject(new Error('canvas 节点未找到'))
      })
  })
}

module.exports = { drawQR, getCanvasNode }
