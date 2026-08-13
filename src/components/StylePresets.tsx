import { useEffect, useRef } from 'react'
import QRCodeStyling from 'qr-code-styling'
import { DEFAULT_STYLE, type StylePreset, type StyleState } from '@/types/qr'
import { STYLE_PRESETS } from '@/lib/style-presets'

/** 单个模板缩略图:用 qr-code-styling 实时渲染,无需图片资源 */
function PresetThumb({ preset }: { preset: StylePreset }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const s = { ...DEFAULT_STYLE, ...preset.style }
    const qr = new QRCodeStyling({
      width: 56,
      height: 56,
      data: '码力',
      margin: 2,
      qrOptions: { errorCorrectionLevel: 'M' },
      dotsOptions: { color: s.fgColor, type: s.dotType },
      backgroundOptions: { color: s.bgColor },
      cornersSquareOptions: { color: s.fgColor, type: s.cornerSquareType },
      cornersDotOptions: { color: s.fgColor, type: s.cornerDotType },
    })
    el.innerHTML = ''
    qr.append(el)
  }, [preset])
  return <div ref={ref} className="h-14 w-14" />
}

export default function StylePresets({
  current,
  onApply,
}: {
  current: StyleState
  onApply: (preset: StylePreset) => void
}) {
  // 当前样式是否命中某模板(用于高亮)
  const isActive = (p: StylePreset) =>
    p.style.fgColor === current.fgColor &&
    p.style.bgColor === current.bgColor &&
    p.style.dotType === current.dotType

  return (
    <div className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1">
      {STYLE_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onApply(p)}
          title={p.name}
          className={`flex shrink-0 flex-col items-center gap-1 rounded-lg border p-2 transition hover:border-emerald-500 hover:shadow-sm ${
            isActive(p) ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-input'
          }`}
        >
          <PresetThumb preset={p} />
          <span className="text-[11px] text-muted-foreground">{p.name}</span>
        </button>
      ))}
    </div>
  )
}
