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
  const { cornerSquareType, cornerDotType, cornerFill, bgFill } = styles
  ctx.fillStyle = cornerFill
  if (cornerSquareType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 3.5 * cell)
    ctx.fill()
  } else if (cornerSquareType === 'extra-rounded') {
    roundRectPath(ctx, x, y, 7 * cell + 0.5, 7 * cell + 0.5, cell * 2.2)
    ctx.fill()
  } else {
    ctx.fillRect(x, y, 7 * cell + 0.5, 7 * cell + 0.5)
  }
  ctx.fillStyle = bgFill
  if (cornerSquareType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 2.5 * cell)
    ctx.fill()
  } else if (cornerSquareType === 'extra-rounded') {
    roundRectPath(ctx, x + cell, y + cell, 5 * cell + 0.5, 5 * cell + 0.5, cell * 1.4)
    ctx.fill()
  } else {
    ctx.fillRect(x + cell, y + cell, 5 * cell + 0.5, 5 * cell + 0.5)
  }
  ctx.fillStyle = cornerFill
  if (cornerDotType === 'dot') {
    circlePath(ctx, x + 3.5 * cell, y + 3.5 * cell, 1.5 * cell)
    ctx.fill()
  } else {
    ctx.fillRect(x + 2 * cell, y + 2 * cell, 3 * cell + 0.5, 3 * cell + 0.5)
  }
}

function loadImage(canvas, src) {
  if (!src) return Promise.resolve(null)
  return new Promise((resolve) => {
    const img = canvas.createImage()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** 等比铺满绘制(背景图 cover 模式) */
function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height)
  const iw = img.width * s
  const ih = img.height * s
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
}

/** 生成二维码矩阵;densityAdd>0 时在自动版本基础上调密(码点更多更小),放不下自动回退 */
function makeQr(text, ecLevel, densityAdd) {
  const auto = qrcode(0, ecLevel)
  auto.addData(text)
  auto.make()
  const add = Number(densityAdd) || 0
  if (!add) return auto
  const v = Math.min(40, Math.round((auto.getModuleCount() - 17) / 4) + add)
  if (v <= 0) return auto
  try {
    const q = qrcode(v, ecLevel)
    q.addData(text)
    q.make()
    return q
  } catch (e) {
    return auto
  }
}

/**
 * 在 canvas 2d 节点上绘制(美化)二维码。
 * @param {Object} canvas SelectorQuery 获取的 canvas node
 * @param {Object} opts
 *   { text, size, margin, fgColor, bgColor, ecLevel,
 *     dotType, cornerSquareType, cornerDotType,
 *     logo(图片地址), logoIcon(emoji 图标,优先于图片), logoSize, logoMargin,
 *     logoShape('square'|'rounded'|'circle'), logoShadow,
 *     fgGradient: {enabled,type:'linear'|'radial',from,to},
 *     cornerColor(定位角独立色,空 跟随前景),
 *     bgImage(整码背景图 URL),
 *     labelText, labelPosition('top'|'middle'|'bottom'),
 *     densityAdd(0/2/5/8 点密度增量) }
 * @returns {Promise<{height:number}>} 全部绘制完成后 resolve,height 为画布逻辑高
 */
async function drawQR(canvas, opts) {
  opts = opts || {}
  const text = opts.text || ' '
  const size = opts.size || 280
  const margin = opts.margin == null ? 2 : opts.margin
  const ecLevel = opts.ecLevel || 'M'
  const labelText = String(opts.labelText || '').trim()
  const labelPos = opts.labelPosition || 'bottom'
  // 码上/码下:码外加一行文字带;码中:文字白条压在码中央(建议容错 H)
  const labelH = labelText && labelPos !== 'middle' ? Math.round(size * 0.14) : 0
  const qrY = labelPos === 'top' ? labelH : 0
  const middleBand = labelText && labelPos === 'middle' ? Math.round(size * 0.16) : 0
  const height = size + labelH

  const [bgImg, logoImg] = await Promise.all([
    loadImage(canvas, opts.bgImage),
    loadImage(canvas, opts.logoIcon ? '' : opts.logo),
  ])

  const qr = makeQr(text, ecLevel, opts.densityAdd)
  const count = qr.getModuleCount()

  const ctx = canvas.getContext('2d')
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  const dpr = info.pixelRatio
  canvas.width = size * dpr
  canvas.height = height * dpr
  ctx.scale(dpr, dpr)

  // 背景层:纯色打底,背景图 cover 覆盖
  ctx.fillStyle = opts.bgColor || '#ffffff'
  ctx.fillRect(0, 0, size, height)
  if (bgImg) drawCover(ctx, bgImg, 0, qrY, size, size)

  // 前景填充:纯色或双色渐变(码点与定位角共用,定位角可被 cornerColor 覆盖)
  const grad = opts.fgGradient
  let fgFill = opts.fgColor || '#1a1a2e'
  if (grad && grad.enabled) {
    const g =
      grad.type === 'radial'
        ? ctx.createRadialGradient(size / 2, qrY + size / 2, 0, size / 2, qrY + size / 2, size / 2)
        : ctx.createLinearGradient(0, qrY, size, qrY + size)
    g.addColorStop(0, grad.from || fgFill)
    g.addColorStop(1, grad.to || fgFill)
    fgFill = g
  }
  const styles = {
    cornerFill: opts.cornerColor || fgFill,
    bgFill: opts.bgColor || '#ffffff',
    cornerSquareType: opts.cornerSquareType || 'square',
    cornerDotType: opts.cornerDotType || 'square',
  }

  const cell = size / (count + margin * 2)
  ctx.fillStyle = fgFill
  const inFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7)
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.isDark(r, c) || inFinder(r, c)) continue
      drawModule(ctx, opts.dotType || 'square', (c + margin) * cell, qrY + (r + margin) * cell, cell)
    }
  }

  const off = margin * cell
  drawFinder(ctx, styles, off, qrY + off, cell)
  drawFinder(ctx, styles, off + (count - 7) * cell, qrY + off, cell)
  drawFinder(ctx, styles, off, qrY + off + (count - 7) * cell, cell)

  // 文字标签:码上/码下为独立行,码中为白条压码(靠容错还原)
  if (labelText) {
    if (labelPos === 'middle') {
      const bw = size * 0.86
      const bh = middleBand
      ctx.fillStyle = opts.bgColor || '#ffffff'
      roundRectPath(ctx, (size - bw) / 2, qrY + size / 2 - bh / 2, bw, bh, bh * 0.18)
      ctx.fill()
      ctx.fillStyle = opts.fgColor || '#1a1a2e'
      ctx.font = 'bold ' + Math.floor(bh * 0.5) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(labelText, size / 2, qrY + size / 2 + bh * 0.03, bw * 0.94)
    } else {
      const y0 = labelPos === 'top' ? 0 : size
      ctx.fillStyle = opts.bgColor || '#ffffff'
      ctx.fillRect(0, y0, size, labelH)
      ctx.fillStyle = opts.fgColor || '#1a1a2e'
      ctx.font = 'bold ' + Math.floor(labelH * 0.42) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(labelText, size / 2, y0 + labelH / 2, size * 0.94)
    }
  }

  // Logo:衬底(方/圆角/圆,可投影) + 上传图片或 emoji 图标
  const logoSrc = opts.logoIcon || (logoImg ? 'img' : '')
  if (logoSrc) {
    const boxSide = size * (opts.logoSize || 0.35)
    const pad = Math.max(2, (opts.logoMargin == null ? 8 : opts.logoMargin) * (size / 220))
    const total = boxSide + pad * 2
    const x0 = (size - total) / 2
    const y0 = qrY + (size - total) / 2
    const shape = opts.logoShape || 'rounded'
    if (opts.logoShadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)'
      ctx.shadowBlur = pad
      ctx.shadowOffsetY = Math.max(1, pad * 0.3)
    }
    ctx.fillStyle = '#ffffff'
    if (shape === 'circle') {
      circlePath(ctx, x0 + total / 2, y0 + total / 2, total / 2)
      ctx.fill()
    } else if (shape === 'square') {
      ctx.fillRect(x0, y0, total, total)
    } else {
      roundRectPath(ctx, x0, y0, total, total, total * 0.18)
      ctx.fill()
    }
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
    const cx = size / 2
    const cy = qrY + size / 2
    if (opts.logoIcon) {
      ctx.font = Math.floor(boxSide * 0.78) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(opts.logoIcon, cx, cy + boxSide * 0.05)
    } else {
      ctx.drawImage(logoImg, cx - boxSide / 2, cy - boxSide / 2, boxSide, boxSide)
    }
  }

  return { height }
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
