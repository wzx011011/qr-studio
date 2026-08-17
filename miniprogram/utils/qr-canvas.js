const qrcode = require('qrcode-generator')

// 默认 stringToBytes 按 charCode 截断,中文会变乱码 —— 切到库内置 UTF-8 编码
qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']

function roundRectPath(ctx, x, y, w, h, r) {
  if (r > w / 2) r = w / 2
  if (r > h / 2) r = h / 2
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function circlePath(ctx, cx, cy, r) {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.closePath()
}

function diamondPath(ctx, x, y, s) {
  const cx = x + s / 2
  const cy = y + s / 2
  ctx.beginPath()
  ctx.moveTo(cx, y)
  ctx.lineTo(x + s, cy)
  ctx.lineTo(cx, y + s)
  ctx.lineTo(x, cy)
  ctx.closePath()
}

/** 数据码点(非定位区)。形状枚举与网页版 qr-code-styling 对齐。 */
function drawModule(ctx, type, x, y, cell) {
  const s = cell + 0.4
  switch (type) {
    case 'dots':
      circlePath(ctx, x + cell / 2, y + cell / 2, cell / 2 + 0.2)
      break
    case 'rounded':
      roundRectPath(ctx, x - 0.2, y - 0.2, s, s, cell * 0.35)
      break
    case 'classy':
      diamondPath(ctx, x - 0.2, y - 0.2, s)
      break
    case 'classy-rounded':
      // 花瓣感:圆 + 菱形叠合
      circlePath(ctx, x + cell / 2, y + cell / 2, cell * 0.34)
      ctx.fill()
      diamondPath(ctx, x - 0.2, y - 0.2, s)
      break
    case 'square':
    default:
      ctx.fillRect(x, y, cell + 0.5, cell + 0.5)
      return
  }
  ctx.fill()
}

/** 三个定位眼(外框7×7 + 空心5×5 + 中心3×3) */
function drawFinder(ctx, styles, x, y, cell) {
  const { cornerSquareType, cornerDotType, fgColor, bgColor } = styles
  ctx.fillStyle = fgColor
  if (cornerSquareType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 3.5 * cell)
    ctx.fill()
  } else if (cornerSquareType === 'extra-rounded') {
    roundRectPath(ctx, x, y, 7 * cell + 0.5, 7 * cell + 0.5, cell * 2.2)
    ctx.fill()
  } else {
    ctx.fillRect(x, y, 7 * cell + 0.5, 7 * cell + 0.5)
  }
  ctx.fillStyle = bgColor
  if (cornerSquareType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 2.5 * cell)
    ctx.fill()
  } else if (cornerSquareType === 'extra-rounded') {
    roundRectPath(ctx, x + cell, y + cell, 5 * cell + 0.5, 5 * cell + 0.5, cell * 1.4)
    ctx.fill()
  } else {
    ctx.fillRect(x + cell, y + cell, 5 * cell + 0.5, 5 * cell + 0.5)
  }
  ctx.fillStyle = fgColor
  if (cornerDotType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 1.5 * cell)
    ctx.fill()
  } else {
    ctx.fillRect(x + 2 * cell, y + 2 * cell, 3 * cell + 0.5, 3 * cell + 0.5)
  }
}

/**
 * 在 canvas 2d 节点上绘制(美化)二维码。
 * @param {Object} canvas SelectorQuery 获取的 canvas node
 * @param {Object} opts
 *   { text, size, margin, fgColor, bgColor, ecLevel,
 *     dotType, cornerSquareType, cornerDotType,
 *     logo, logoSize(0-1 占整图比例), logoMargin }
 * @returns {Promise<void>} Logo 异步加载完成后 resolve,保存相册前应等待
 */
function drawQR(canvas, opts) {
  opts = opts || {}
  const text = opts.text || ' '
  const size = opts.size || 280
  const margin = opts.margin == null ? 2 : opts.margin
  const styles = {
    fgColor: opts.fgColor || '#1a1a2e',
    bgColor: opts.bgColor || '#ffffff',
    dotType: opts.dotType || 'square',
    cornerSquareType: opts.cornerSquareType || 'square',
    cornerDotType: opts.cornerDotType || 'square',
  }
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

  ctx.fillStyle = styles.bgColor
  ctx.fillRect(0, 0, size, size)

  const cell = size / (count + margin * 2)
  ctx.fillStyle = styles.fgColor
  const inFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7)
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.isDark(r, c) || inFinder(r, c)) continue
      drawModule(ctx, styles.dotType, (c + margin) * cell, (r + margin) * cell, cell)
    }
  }

  const off = margin * cell
  drawFinder(ctx, styles, off, off, cell)
  drawFinder(ctx, styles, off + (count - 7) * cell, off, cell)
  drawFinder(ctx, styles, off, off + (count - 7) * cell, cell)

  if (!opts.logo) return Promise.resolve()
  const boxSide = size * (opts.logoSize || 0.35)
  const pad = Math.max(2, (opts.logoMargin == null ? 8 : opts.logoMargin) * (size / 220))
  const x0 = (size - boxSide) / 2 - pad
  const y0 = x0
  ctx.fillStyle = '#ffffff'
  roundRectPath(ctx, x0, y0, boxSide + pad * 2, boxSide + pad * 2, pad * 0.9)
  ctx.fill()

  return new Promise((resolve) => {
    const img = canvas.createImage()
    img.onload = () => {
      ctx.drawImage(img, (size - boxSide) / 2, (size - boxSide) / 2, boxSide, boxSide)
      resolve()
    }
    img.onerror = () => resolve()
    img.src = opts.logo
  })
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
