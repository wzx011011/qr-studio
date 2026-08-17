import { useEffect, useRef } from 'react'
import QRCodeStyling from 'qr-code-styling'
import qrcode from 'qrcode-generator'
import type { StyleState } from '@/types/qr'

type QrTypeNumber = Parameters<typeof qrcode>[0]
type QrEcLevel = Parameters<typeof qrcode>[1]
type QrOptions = ConstructorParameters<typeof QRCodeStyling>[0]

/** 样式 → qr-code-styling 颜色/形状选项(渐变/定位角色/背景图) */
export function qrStyleOptions(style: StyleState) {
  const g = style.fgGradient
  const dotsColor = g?.enabled
    ? ({ type: g.type, rotation: g.type === 'linear' ? Math.PI / 4 : 0, colorStops: [{ offset: 0, color: g.from }, { offset: 1, color: g.to }] } as unknown as string)
    : style.fgColor
  const corner = style.cornerColor || style.fgColor
  return {
    dotsOptions: { color: dotsColor, type: style.dotType },
    backgroundOptions: style.bgImage ? { image: style.bgImage } : { color: style.bgColor },
    cornersSquareOptions: { color: corner, type: style.cornerSquareType },
    cornersDotOptions: { color: corner, type: style.cornerDotType },
  }
}

/** 点密度:在自动版本上 +densityAdd(码点更多更细);内容放不下自动回退 0(=自动) */
export function computeTypeNumber(data: string, ec: string, densityAdd: number): number {
  if (!densityAdd) return 0
  const level = ec as QrEcLevel
  try {
    const auto = qrcode(0 as QrTypeNumber, level)
    auto.addData(data)
    auto.make()
    const v = Math.min(40, Math.round((auto.getModuleCount() - 17) / 4) + densityAdd)
    if (v <= 0) return 0
    const q = qrcode(v as QrTypeNumber, level)
    q.addData(data)
    q.make()
    return v
  } catch {
    return 0
  }
}

function loadImageEl(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/**
 * Logo(上传图 / emoji 图标)+ 衬底形状(方/圆角/圆)+ 投影烘焙成一张 dataURL,
 * 交给 qr-code-styling 的 image 渲染 —— 库本身不支持形状/投影/emoji,烘进去最稳。
 * 返回 null 表示无 Logo。
 */
export async function bakeLogoImage(style: StyleState): Promise<string | null> {
  if (!style.logoIcon && !style.logo) return null
  const S = 256
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')
  if (!ctx) return style.logo

  const box = 226 // 衬底边长
  const x0 = (S - box) / 2
  if (style.logoShadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.35)'
    ctx.shadowBlur = 12
    ctx.shadowOffsetY = 5
  }
  ctx.fillStyle = '#ffffff'
  if (style.logoShape === 'circle') {
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, box / 2, 0, Math.PI * 2)
    ctx.fill()
  } else if (style.logoShape === 'square') {
    ctx.fillRect(x0, x0, box, box)
  } else {
    const r = box * 0.18
    ctx.beginPath()
    ctx.moveTo(x0 + r, x0)
    ctx.arcTo(x0 + box, x0, x0 + box, x0 + box, r)
    ctx.arcTo(x0 + box, x0 + box, x0, x0 + box, r)
    ctx.arcTo(x0, x0 + box, x0, x0, r)
    ctx.arcTo(x0, x0, x0 + box, x0, r)
    ctx.closePath()
    ctx.fill()
  }
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  const inner = box * 0.82
  if (style.logoIcon) {
    ctx.font = `${Math.floor(inner * 0.9)}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(style.logoIcon, S / 2, S / 2 + inner * 0.04)
  } else {
    const img = await loadImageEl(style.logo!)
    if (!img) return style.logo
    ctx.drawImage(img, (S - inner) / 2, (S - inner) / 2, inner, inner)
  }
  return canvas.toDataURL('image/png')
}

/** 烘焙后整图(含衬底)占 imageSize 的比例,据此放大 imageSize 保持视觉码径一致 */
const BAKED_RATIO = 226 / 256

/** 构建 qr-code-styling 完整选项(含 Logo 烘焙与点密度) */
export async function buildQrOptions(style: StyleState, data: string): Promise<QrOptions> {
  const baked = await bakeLogoImage(style)
  const typeNumber = computeTypeNumber(data || '码力二维码', style.ecLevel, style.densityAdd || 0)
  const options = {
    width: style.size,
    height: style.size,
    type: 'canvas' as const,
    data: data || '码力二维码',
    margin: style.margin,
    qrOptions: {
      errorCorrectionLevel: style.ecLevel,
      ...(typeNumber ? { typeNumber } : {}),
    },
    ...(baked
      ? {
          image: baked,
          imageOptions: { crossOrigin: 'anonymous', margin: 0, imageSize: style.logoSize / BAKED_RATIO, hideBackgroundDots: true },
        }
      : {
          image: style.logo ?? undefined,
          imageOptions: {
            crossOrigin: 'anonymous',
            margin: style.logoMargin,
            imageSize: style.logoSize,
            hideBackgroundDots: style.hideBgDots,
          },
        }),
    ...qrStyleOptions(style),
  }
  return options as QrOptions
}

/** 文字标签行高(占码宽比例,与小程序端一致) */
export function labelBandHeight(size: number) {
  return Math.round(size * 0.14)
}

/**
 * 码图 + 文字标签合成(码上/码中/码下)。
 * 码中:白条压在码中央(靠容错还原);返回合成后的 dataURL,失败返回 null(调用方退回原图)。
 */
export async function compositeLabel(raw: Blob, style: StyleState, ext: 'png' | 'jpeg'): Promise<string | null> {
  const text = style.labelText.trim()
  if (!text) return null
  try {
    const url = URL.createObjectURL(raw)
    const img = await loadImageEl(url)
    URL.revokeObjectURL(url)
    if (!img) return null
    const size = style.size
    const band = labelBandHeight(size)
    const middle = style.labelPosition === 'middle'
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = middle ? size : size + band
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, size, size)
    const font = `bold ${Math.floor((middle ? size * 0.16 : band) * 0.45)}px sans-serif`
    if (middle) {
      const bw = size * 0.86
      const bh = Math.round(size * 0.16)
      ctx.fillStyle = style.bgColor || '#ffffff'
      ctx.fillRect((size - bw) / 2, size / 2 - bh / 2, bw, bh)
      ctx.fillStyle = style.fgColor
      ctx.font = font
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, size / 2, size / 2 + bh * 0.03, bw * 0.94)
    } else {
      const y0 = style.labelPosition === 'top' ? 0 : size
      ctx.fillStyle = style.bgColor || '#ffffff'
      ctx.fillRect(0, y0, size, band)
      ctx.fillStyle = style.fgColor
      ctx.font = font
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, size / 2, y0 + band / 2, size * 0.94)
    }
    return canvas.toDataURL(`image/${ext}`)
  } catch {
    return null
  }
}

/** 预览/生成共用:style+payload → 挂载并防抖更新一个 QRCodeStyling 实例 */
export function useStyledQr(previewRef: React.RefObject<HTMLDivElement | null>, style: StyleState, payload: string) {
  const qrRef = useRef<QRCodeStyling | null>(null)
  useEffect(() => {
    let cancelled = false
    const t = window.setTimeout(async () => {
      const options = await buildQrOptions(style, payload)
      if (cancelled) return
      if (!qrRef.current) {
        const qr = new QRCodeStyling(options)
        qrRef.current = qr
        if (previewRef.current) {
          previewRef.current.innerHTML = ''
          qr.append(previewRef.current)
        }
      } else {
        qrRef.current.update(options)
      }
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [style, payload, previewRef])
  return qrRef
}
