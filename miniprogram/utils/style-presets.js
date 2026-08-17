// 移植自 src/lib/style-presets.ts —— 与网页版同一套样式模板,
// style 字段(dotType/cornerSquareType/cornerDotType)与 H5 落地页 qr-code-styling 完全兼容
const STYLE_PRESETS = [
  { id: 'classic', name: '经典黑', style: { fgColor: '#1a1a2e', bgColor: '#ffffff', dotType: 'square', cornerSquareType: 'square', cornerDotType: 'square' } },
  { id: 'ink-blue', name: '墨蓝', style: { fgColor: '#1e3a8a', bgColor: '#ffffff', dotType: 'square', cornerSquareType: 'square', cornerDotType: 'square' } },
  { id: 'green', name: '翠绿', style: { fgColor: '#059669', bgColor: '#ffffff', dotType: 'rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'brick', name: '砖红', style: { fgColor: '#dc2626', bgColor: '#fff7ed', dotType: 'square', cornerSquareType: 'square', cornerDotType: 'square' } },
  { id: 'dark-night', name: '暗夜', style: { fgColor: '#f8fafc', bgColor: '#0f172a', dotType: 'rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'dot-blue', name: '圆点蓝', style: { fgColor: '#2563eb', bgColor: '#ffffff', dotType: 'dots', cornerSquareType: 'dot', cornerDotType: 'dot' } },
  { id: 'petal-purple', name: '花瓣紫', style: { fgColor: '#7c3aed', bgColor: '#ffffff', dotType: 'classy', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'rounded-cyan', name: '圆角青', style: { fgColor: '#0891b2', bgColor: '#ffffff', dotType: 'rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'warm-orange', name: '暖橙', style: { fgColor: '#ea580c', bgColor: '#fffbeb', dotType: 'classy-rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'gray', name: '极简灰', style: { fgColor: '#374151', bgColor: '#f9fafb', dotType: 'square', cornerSquareType: 'square', cornerDotType: 'square' } },
  { id: 'sakura', name: '粉樱', style: { fgColor: '#db2777', bgColor: '#fdf2f8', dotType: 'dots', cornerSquareType: 'dot', cornerDotType: 'dot' } },
  { id: 'deep-sea', name: '深海', style: { fgColor: '#ffffff', bgColor: '#0f766e', dotType: 'rounded', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'gold-night', name: '鎏金夜', style: { fgColor: '#fbbf24', bgColor: '#111827', dotType: 'dots', cornerSquareType: 'extra-rounded', cornerDotType: 'dot' } },
  { id: 'business', name: '商务', style: { fgColor: '#1e40af', bgColor: '#eff6ff', dotType: 'classy-rounded', cornerSquareType: 'square', cornerDotType: 'square' } },
  { id: 'retro', name: '复古', style: { fgColor: '#78350f', bgColor: '#fef3c7', dotType: 'classy', cornerSquareType: 'square', cornerDotType: 'square' } },
]

module.exports = { STYLE_PRESETS }
