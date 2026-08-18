import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Palette, Save, Trash2, ArrowLeft, Download, ScanLine } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { useAuth } from '@/context/AuthContext'
import { compositeLabel, labelBandHeight, useStyledQr } from '@/lib/qr-image'
import { takeHandoff, setResult } from '@/lib/beautify-store'
import { STYLE_PRESETS } from '@/lib/style-presets'
import { deleteStylePreset, listStylePresets, saveStylePreset, type StylePresetRecord } from '@/api/style'
import { updateCode, decodeImage } from '@/api/codes'
import { DEFAULT_STYLE, type StyleState } from '@/types/qr'

const DOT_TYPES = [
  { v: 'square', l: '方形' },
  { v: 'rounded', l: '圆角' },
  { v: 'dots', l: '圆点' },
  { v: 'classy', l: '经典' },
  { v: 'classy-rounded', l: '花瓣' },
] as const

const CORNER_SQUARES = [
  { v: 'square', l: '方形' },
  { v: 'extra-rounded', l: '圆角' },
  { v: 'dot', l: '圆形' },
] as const

const CORNER_DOTS = [
  { v: 'square', l: '方形' },
  { v: 'dot', l: '圆形' },
] as const

const LOGO_SHAPES = [
  { v: 'square', l: '方形' },
  { v: 'rounded', l: '圆角' },
  { v: 'circle', l: '圆形' },
] as const

const LABEL_POSITIONS = [
  { v: 'bottom', l: '码下' },
  { v: 'top', l: '码上' },
  { v: 'middle', l: '码中' },
] as const

const MARGINS = [
  { v: 2, l: '小' },
  { v: 4, l: '中' },
  { v: 6, l: '大' },
  { v: 8, l: '特大' },
] as const

const DENSITIES = [
  { v: 0, l: '自动' },
  { v: 2, l: '较密' },
  { v: 5, l: '密集' },
  { v: 8, l: '超密' },
] as const

const EC_LEVELS = ['L', 'M', 'Q', 'H'] as const

const ICON_LIB: { cat: string; icons: string[] }[] = [
  { cat: '通用图标', icons: ['📶', '☎️', '💬', '🏠', '👤', '🛒', '📧', '🔗', '⭐', '❤️', '📍', '🕐'] },
  { cat: '行业图标', icons: ['🍜', '🏗️', '🎓', '💊', '🔧', '🚚', '💰', '🐾', '🌾', '⚙️', '🏢', '🏥'] },
]

const FG_SWATCHES = ['#1a1a2e', '#1e3a8a', '#2563eb', '#0891b2', '#059669', '#2f9e44', '#ea580c', '#dc2626', '#db2777', '#7c3aed', '#f59f00', '#78350f']
const GRAD_SWATCHES = ['#0ea5e9', '#10b981', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#f59f00', '#059669', '#1a1a2e', '#f8fafc']

function Chip({ active, children, onClick }: { active?: boolean; children: React.ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
        active ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-input bg-background hover:bg-muted'
      }`}
    >
      {children}
    </button>
  )
}

function ColorField({ label, value, onChange, allowEmpty }: { label: string; value: string | null; onChange: (v: string | null) => void; allowEmpty?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">
        {label}
        {allowEmpty && <span className="ml-1">(空=跟随码色)</span>}
      </Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value || '#1a1a2e'}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
        />
        <Input value={value ?? ''} placeholder="跟随码色" onChange={(e) => onChange(e.target.value || null)} className="h-9 font-mono text-xs" />
        {allowEmpty && value && (
          <Button variant="outline" size="sm" className="h-9" onClick={() => onChange(null)}>
            跟随
          </Button>
        )}
      </div>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className="pt-2 text-sm font-medium">{children}</div>
}

/** 独立二维码美化编辑器(草料网页同款形态):左设置 / 右预览+我的样式+下载 */
export default function Beautify() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [payload, setPayload] = useState('码力二维码')
  const [style, setStyle] = useState<StyleState>(DEFAULT_STYLE)
  const [codeId, setCodeId] = useState<string | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [presets, setPresets] = useState<StylePresetRecord[]>([])
  const [presetsLoading, setPresetsLoading] = useState(false)

  const previewRef = useRef<HTMLDivElement>(null)
  const qrRef = useStyledQr(previewRef, style, payload)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const bgInputRef = useRef<HTMLInputElement>(null)
  const decodeInputRef = useRef<HTMLInputElement>(null)
  const [decodeBusy, setDecodeBusy] = useState(false)

  // 上传二维码图片 → 后端解码 → 填入内容继续美化
  const handleDecodeUpload = (file: File | undefined) => {
    if (!file) return
    if (!user) {
      toast.error('登录后可使用图片识别')
      return
    }
    const r = new FileReader()
    r.onload = async () => {
      setDecodeBusy(true)
      try {
        const { text } = await decodeImage(r.result as string)
        setPayload(text)
        toast.success('识别成功,已填入内容')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '识别失败')
      } finally {
        setDecodeBusy(false)
      }
    }
    r.readAsDataURL(file)
  }

  // 带交接数据(生成器/控制台跳转)则载入;直接访问时与草料美化页一致,可独立使用
  useEffect(() => {
    const h = takeHandoff()
    if (h) {
      setPayload(h.payload)
      setStyle({ ...DEFAULT_STYLE, ...h.style })
      setCodeId(h.codeId)
    }
  }, [])

  // 登录态下加载我的样式
  useEffect(() => {
    if (!user) return
    setPresetsLoading(true)
    listStylePresets()
      .then((r) => setPresets(r.presets))
      .catch(() => {})
      .finally(() => setPresetsLoading(false))
  }, [user])

  const patch = useCallback(<K extends keyof StyleState>(key: K, value: StyleState[K]) => {
    setStyle((s) => ({ ...s, [key]: value }))
  }, [])

  const applyPreset = (presetStyle: Partial<StyleState>) => {
    setStyle((s) => ({ ...s, ...presetStyle }))
  }

  const handleLogoUpload = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setStyle((s) => ({ ...s, logo: reader.result as string, logoIcon: '' }))
      if (style.ecLevel !== 'H' && style.ecLevel !== 'Q') {
        setStyle((s) => ({ ...s, logo: reader.result as string, logoIcon: '', ecLevel: 'H' }))
        toast.info('已自动将容错级别调整为 H,确保加 Logo 后仍可识别')
      }
    }
    reader.readAsDataURL(file)
  }

  const handleBgUpload = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件')
      return
    }
    const reader = new FileReader()
    reader.onload = () => patch('bgImage', reader.result as string)
    reader.readAsDataURL(file)
  }

  const savePreset = async () => {
    if (!user) {
      toast.error('登录后可把样式保存到账号')
      return
    }
    const name = window.prompt('样式名称', `我的样式 ${presets.length + 1}`)
    if (!name) return
    try {
      await saveStylePreset(name, style)
      toast.success('样式已保存')
      const r = await listStylePresets()
      setPresets(r.presets)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '保存失败')
    }
  }

  const removePreset = async (id: string) => {
    try {
      await deleteStylePreset(id)
      setPresets((p) => p.filter((x) => x.id !== id))
    } catch {
      toast.error('删除失败')
    }
  }

  const download = async (ext: 'png' | 'jpeg' | 'svg') => {
    if (!qrRef.current) return
    try {
      if (style.labelText.trim() && ext !== 'svg') {
        const raw = await qrRef.current.getRawData(ext)
        if (raw) {
          const blob = raw instanceof Blob ? raw : new Blob([raw as BlobPart])
          const url = await compositeLabel(blob, style, ext)
          if (url) {
            const a = document.createElement('a')
            a.href = url
            a.download = `qrcode-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`
            a.click()
            toast.success(`已下载 ${ext.toUpperCase()} 图片`)
            return
          }
        }
      }
      await qrRef.current.download({ name: `qrcode-${Date.now()}`, extension: ext })
      toast.success(`已下载 ${ext.toUpperCase()} 图片`)
    } catch {
      toast.error('下载失败')
    }
  }

  const done = async () => {
    if (codeId) {
      setSaving(true)
      try {
        await updateCode(codeId, { style })
        toast.success('样式已保存到该活码')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '保存失败')
        setSaving(false)
        return
      }
      setSaving(false)
      navigate(-1)
      return
    }
    // 无 codeId:结果带回生成器(直接访问本页时,把样式应用到生成器当前内容)
    setResult(style)
    navigate('/')
  }

  const labelBand = style.labelText.trim() ? labelBandHeight(280) : 0
  const middleLabel = style.labelText.trim() && style.labelPosition === 'middle'

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-2 text-lg font-semibold">
            <Palette className="h-5 w-5 text-emerald-600" />
            二维码美化
          </div>
          {codeId && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">编辑已有活码</span>}
        </div>
        <Button onClick={done} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
          {codeId ? (saving ? '保存中...' : '保存到活码') : '完成,返回应用样式'}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        {/* ===== 左:全部样式设置 ===== */}
        <Card>
          <CardContent className="space-y-4">
            <SectionTitle>样式模板(一键美化,可继续微调)</SectionTitle>
            <div className="flex flex-wrap gap-2">
              {STYLE_PRESETS.map((p) => (
                <Chip key={p.id} active={style.fgColor === p.style.fgColor && style.dotType === p.style.dotType} onClick={() => applyPreset(p.style)}>
                  {p.name}
                </Chip>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField label="码色" value={style.fgColor} onChange={(v) => patch('fgColor', v ?? '#1a1a2e')} />
              <ColorField label="背景色" value={style.bgColor} onChange={(v) => patch('bgColor', v ?? '#ffffff')} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FG_SWATCHES.map((c) => (
                <button key={c} type="button" aria-label={`码色 ${c}`} onClick={() => patch('fgColor', c)} className={`h-6 w-6 rounded-full border-2 ${style.fgColor === c ? 'border-emerald-500' : 'border-transparent'}`} style={{ background: c }} />
              ))}
            </div>

            <SectionTitle>码点渐变色</SectionTitle>
            <div className="flex items-center gap-3">
              <Switch checked={style.fgGradient.enabled} onCheckedChange={(v) => patch('fgGradient', { ...style.fgGradient, enabled: v })} />
              <span className="text-xs text-muted-foreground">双色渐变(线性/径向)</span>
            </div>
            {style.fgGradient.enabled && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <Chip active={style.fgGradient.type === 'linear'} onClick={() => patch('fgGradient', { ...style.fgGradient, type: 'linear' })}>
                    线性
                  </Chip>
                  <Chip active={style.fgGradient.type === 'radial'} onClick={() => patch('fgGradient', { ...style.fgGradient, type: 'radial' })}>
                    径向
                  </Chip>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ColorField label="起点色" value={style.fgGradient.from} onChange={(v) => patch('fgGradient', { ...style.fgGradient, from: v ?? '#0ea5e9' })} />
                  <ColorField label="终点色" value={style.fgGradient.to} onChange={(v) => patch('fgGradient', { ...style.fgGradient, to: v ?? '#10b981' })} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {GRAD_SWATCHES.map((c) => (
                    <span key={c} className="flex gap-1">
                      <button type="button" aria-label={`渐变起 ${c}`} onClick={() => patch('fgGradient', { ...style.fgGradient, from: c })} className={`h-6 w-6 rounded-full border-2 ${style.fgGradient.from === c ? 'border-emerald-500' : 'border-transparent'}`} style={{ background: c }} />
                      <button type="button" aria-label={`渐变止 ${c}`} onClick={() => patch('fgGradient', { ...style.fgGradient, to: c })} className={`h-6 w-6 rounded-full border-2 ${style.fgGradient.to === c ? 'border-emerald-500' : 'border-transparent'}`} style={{ background: c }} />
                    </span>
                  ))}
                </div>
              </div>
            )}

            <SectionTitle>码点 / 定位角形状</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">码点形状</Label>
                <div className="flex flex-wrap gap-1.5">
                  {DOT_TYPES.map((t) => (
                    <Chip key={t.v} active={style.dotType === t.v} onClick={() => patch('dotType', t.v)}>
                      {t.l}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">定位框形状</Label>
                <div className="flex flex-wrap gap-1.5">
                  {CORNER_SQUARES.map((t) => (
                    <Chip key={t.v} active={style.cornerSquareType === t.v} onClick={() => patch('cornerSquareType', t.v)}>
                      {t.l}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">定位点形状</Label>
                <div className="flex flex-wrap gap-1.5">
                  {CORNER_DOTS.map((t) => (
                    <Chip key={t.v} active={style.cornerDotType === t.v} onClick={() => patch('cornerDotType', t.v)}>
                      {t.l}
                    </Chip>
                  ))}
                </div>
              </div>
            </div>
            <ColorField label="定位角独立配色" value={style.cornerColor} onChange={(v) => patch('cornerColor', v)} allowEmpty />

            <SectionTitle>Logo</SectionTitle>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={logoInputRef} type="file" accept="image/*" hidden onChange={(e) => handleLogoUpload(e.target.files?.[0])} />
              <Button variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                上传 Logo 图片
              </Button>
              {(style.logo || style.logoIcon) && (
                <Button variant="outline" size="sm" onClick={() => setStyle((s) => ({ ...s, logo: null, logoIcon: '' }))}>
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> 移除
                </Button>
              )}
              <div className="flex items-center gap-1.5">
                {LOGO_SHAPES.map((t) => (
                  <Chip key={t.v} active={style.logoShape === t.v} onClick={() => patch('logoShape', t.v)}>
                    {t.l}
                  </Chip>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={style.logoShadow} onCheckedChange={(v) => patch('logoShadow', v)} />
                <span className="text-xs text-muted-foreground">投影</span>
              </div>
            </div>
            {(style.logo || style.logoIcon) && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Logo 大小</Label>
                <Slider value={[Math.round(style.logoSize * 100)]} min={15} max={45} step={1} onValueChange={([v]) => patch('logoSize', v / 100)} />
              </div>
            )}
            {ICON_LIB.map((g) => (
              <div key={g.cat} className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{g.cat}(点击选用)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {g.icons.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setStyle((s) => ({ ...s, logoIcon: ic, logo: null }))}
                      className={`h-9 w-9 rounded-lg border text-lg leading-none transition-colors ${style.logoIcon === ic ? 'border-emerald-500 bg-emerald-50' : 'border-input bg-muted/40 hover:bg-muted'}`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <SectionTitle>文字标签(印刷进码图)</SectionTitle>
            <Input value={style.labelText} placeholder="如:扫码关注我们" onChange={(e) => patch('labelText', e.target.value)} />
            <div className="flex flex-wrap items-center gap-2">
              {LABEL_POSITIONS.map((t) => (
                <Chip key={t.v} active={style.labelPosition === t.v} onClick={() => patch('labelPosition', t.v)}>
                  {t.l}
                </Chip>
              ))}
              {style.labelPosition === 'middle' && <span className="text-xs text-muted-foreground">文字压在码中央,建议容错 H</span>}
            </div>

            <SectionTitle>背景图(铺满整码)</SectionTitle>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={bgInputRef} type="file" accept="image/*" hidden onChange={(e) => handleBgUpload(e.target.files?.[0])} />
              <Button variant="outline" size="sm" onClick={() => bgInputRef.current?.click()}>
                上传背景图
              </Button>
              {style.bgImage && (
                <Button variant="outline" size="sm" onClick={() => patch('bgImage', null)}>
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> 移除
                </Button>
              )}
            </div>

            <SectionTitle>码边距 / 点密度 / 容错</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">码边距</Label>
                <div className="flex flex-wrap gap-1.5">
                  {MARGINS.map((m) => (
                    <Chip key={m.v} active={style.margin === m.v} onClick={() => patch('margin', m.v)}>
                      {m.l}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">点密度(码版本)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {DENSITIES.map((m) => (
                    <Chip key={m.v} active={style.densityAdd === m.v} onClick={() => patch('densityAdd', m.v)}>
                      {m.l}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">容错级别</Label>
                <div className="flex flex-wrap gap-1.5">
                  {EC_LEVELS.map((e) => (
                    <Chip key={e} active={style.ecLevel === e} onClick={() => patch('ecLevel', e)}>
                      {e}
                    </Chip>
                  ))}
                </div>
              </div>
            </div>

            <SectionTitle>下载尺寸</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {[300, 600, 1000].map((s) => (
                <Chip key={s} active={style.size === s} onClick={() => patch('size', s)}>
                  {s} × {s}
                </Chip>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* ===== 右:预览 + 我的样式 + 下载 ===== */}
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <CardTitle className="text-base">实时预览</CardTitle>
              <div className="flex flex-col items-center gap-2" style={style.labelPosition === 'top' && labelBand ? { flexDirection: 'column-reverse' } : undefined}>
                {labelBand > 0 && style.labelPosition !== 'middle' && (
                  <div className="flex max-w-[280px] items-center justify-center overflow-hidden whitespace-nowrap rounded-md border border-dashed" style={{ height: Math.round(labelBand * 0.7), background: style.bgColor, color: style.fgColor, fontWeight: 700 }}>
                    <span className="truncate px-1">{style.labelText.trim()}</span>
                  </div>
                )}
                <div className="relative">
                  <div
                    ref={previewRef}
                    className="mx-auto w-full max-w-[280px] [&>canvas]:h-auto [&>canvas]:w-full [&>svg]:h-auto [&>svg]:w-full"
                  />
                  {middleLabel && (
                    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 truncate rounded bg-white/95 px-3 py-1 text-[13px] font-bold" style={{ color: style.fgColor, maxWidth: '82%' }}>
                      {style.labelText.trim()}
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="outline" size="sm" onClick={() => download('png')}>
                  <Download className="mr-1 h-3.5 w-3.5" /> PNG
                </Button>
                <Button variant="outline" size="sm" onClick={() => download('jpeg')}>
                  JPG
                </Button>
                <Button variant="outline" size="sm" onClick={() => download('svg')}>
                  SVG
                </Button>
              </div>
              <p className="text-center text-xs text-muted-foreground">
                {style.size} × {style.size} px · 容错 {style.ecLevel}
                {style.densityAdd ? ` · 密度+${style.densityAdd}` : ''}
              </p>
              {/* 二维码内容编辑 + 上传已有码图片识别(草料 mh.cli.im 同款入口) */}
              <div className="space-y-1.5 border-t pt-3">
                <Label className="text-xs text-muted-foreground">二维码内容</Label>
                <div className="flex gap-2">
                  <Input value={payload} onChange={(e) => setPayload(e.target.value)} className="h-9 font-mono text-xs" />
                  <input
                    ref={decodeInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => { handleDecodeUpload(e.target.files?.[0]); e.target.value = '' }}
                  />
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => decodeInputRef.current?.click()} disabled={decodeBusy}>
                    <ScanLine className="mr-1 h-3.5 w-3.5" /> {decodeBusy ? '识别中…' : '上传码图识别'}
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground">上传别人已做好的二维码图片,自动识别内容后继续美化</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">我的样式</CardTitle>
                <Button variant="outline" size="sm" onClick={savePreset}>
                  <Save className="mr-1 h-3.5 w-3.5" /> 保存当前
                </Button>
              </div>
              {!user && <p className="text-xs text-muted-foreground">登录后可把样式保存到账号,跨设备复用(小程序端同步可见)。</p>}
              {presetsLoading && <p className="text-xs text-muted-foreground">加载中...</p>}
              {presets.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {presets.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">
                      <button type="button" className="hover:text-emerald-700 hover:underline" onClick={() => setStyle({ ...DEFAULT_STYLE, ...p.style })}>
                        {p.name}
                      </button>
                      <button type="button" aria-label="删除" className="text-muted-foreground hover:text-red-500" onClick={() => removePreset(p.id)}>
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {user && !presetsLoading && presets.length === 0 && <p className="text-xs text-muted-foreground">还没有保存的样式;调好后点「保存当前」。</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
