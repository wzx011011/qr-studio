import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { submitForm, aiFill } from '@/api/share'
import { ApiError } from '@/lib/http'
import type { FormDefinition, FormField } from '@/types/qr'
import { loadRegionTree, type RegionNode } from '@/lib/region-data'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import SignaturePad from './SignaturePad'

export default function FormFiller({
  def,
  code,
  aiReady,
}: {
  def: FormDefinition | null
  code: string
  aiReady?: boolean
}) {
  const fields = def?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [serial, setSerial] = useState<number | null>(null)
  const [count, setCount] = useState(0)
  const [aiBusy, setAiBusy] = useState(false)

  const set = (id: string, v: string) => setValues((s) => ({ ...s, [id]: v }))

  // 显隐规则: 条件字段未选中目标选项时,本字段隐藏(不渲染/不校验/不提交)
  const isVisible = (f: FormField) =>
    !f.visibleWhen || values[f.visibleWhen.field] === f.visibleWhen.option

  const onAiFill = async () => {
    setAiBusy(true)
    try {
      const { values: vals } = await aiFill(code)
      setValues((s) => {
        const next = { ...s }
        for (const [k, v] of Object.entries(vals)) {
          if (typeof v === 'string' && v) next[k] = v
        }
        return next
      })
      toast.success('AI 已填入示例内容,请检查修改')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'AI 填写失败')
    } finally {
      setAiBusy(false)
    }
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    for (const f of fields) {
      if (f.type === 'heading' || !isVisible(f)) continue
      const v = values[f.id] ?? ''
      if (f.required && !v) {
        toast.error(`「${f.label}」为必填项`)
        return
      }
      if (v) {
        if (f.type === 'phone' && !/^1[3-9]\d{9}$/.test(v)) {
          toast.error(`「${f.label}」手机号格式不正确`)
          return
        }
        if (f.type === 'idcard' && !isValidIdCard(v)) {
          toast.error(`「${f.label}」身份证号校验未通过`)
          return
        }
      }
    }
    // 只提交可见字段
    const payload: Record<string, string> = {}
    for (const f of fields) {
      if (f.type === 'heading' || !isVisible(f)) continue
      const v = values[f.id]
      if (v !== undefined && v !== '') payload[f.id] = v
    }
    setSubmitting(true)
    try {
      const res = await submitForm(code, payload)
      setSerial(res.serial ?? null)
      setCount((c) => c + 1)
      const s = def?.settings ?? {}
      if (s.continuous && !s.afterSubmitLink) {
        // 连续收表: 短暂展示凭证后清空继续
        setDone(true)
        window.setTimeout(() => {
          setValues({})
          setDone(false)
          setSerial(null)
          toast.success(`已收取第 ${res.serial ?? count + 1} 份,可继续填写下一位`)
        }, 2000)
      } else {
        setDone(true)
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    const s = def?.settings ?? {}
    return (
      <div className="py-6 text-center">
        <p className="text-3xl">✅</p>
        <p className="mt-2 font-medium text-emerald-600">{s.afterSubmitText || '提交成功，感谢您的填写'}</p>
        {serial != null && (
          <div className="mt-3 rounded-lg border border-dashed border-emerald-300 bg-emerald-50 p-3">
            <p className="text-xs text-emerald-700">您的凭证号(请截图保存)</p>
            <p className="font-mono text-2xl font-bold tracking-widest text-emerald-700">#{serial}</p>
          </div>
        )}
        {count > 1 && <p className="mt-2 text-xs text-muted-foreground">本次已连续收取 {count} 份</p>}
        {s.afterSubmitLink && (
          <Button
            className="mt-4 bg-emerald-600 hover:bg-emerald-700"
            onClick={() => {
              const t = s.afterSubmitLink!
              window.location.href = /^https?:\/\//.test(t) ? t : `/share/${t}`
            }}
          >
            继续前往 →
          </Button>
        )}
        {s.continuous && !s.afterSubmitLink && (
          <p className="mt-2 text-xs text-muted-foreground">即将进入下一位填写…</p>
        )}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {aiReady && fields.length > 0 && (
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={aiBusy} onClick={onAiFill}>
            🤖 {aiBusy ? 'AI 生成中…' : 'AI 帮我填'}
          </Button>
          <span className="text-[11px] text-muted-foreground">自动生成示例内容,可修改后提交</span>
        </div>
      )}
      {fields.map((f) =>
        f.type === 'heading' ? (
          <div key={f.id} className="flex items-center gap-2 border-t pt-4 first:border-t-0 first:pt-0">
            <span className="h-4 w-1 rounded bg-emerald-500" />
            <p className="font-medium">{f.label}</p>
            {f.placeholder && <span className="text-xs text-muted-foreground">{f.placeholder}</span>}
          </div>
        ) : isVisible(f) ? (
          <div key={f.id} className="space-y-1.5">
            <Label>
              {f.label}
              {f.required && <span className="ml-0.5 text-destructive">*</span>}
            </Label>
            <FieldInput field={f} value={values[f.id] ?? ''} onChange={(v) => set(f.id, v)} />
            {(f.type === 'text' || f.type === 'textarea') && (
              <MicButton onText={(t) => set(f.id, ((values[f.id] ?? '') + ' ' + t).trim())} />
            )}
          </div>
        ) : null,
      )}
      {fields.length === 0 && <p className="text-sm text-muted-foreground">该表单暂无字段</p>}
      <Button
        type="submit"
        className="w-full bg-emerald-600 hover:bg-emerald-700"
        disabled={submitting || fields.length === 0}
      >
        {submitting ? '提交中…' : '提交'}
      </Button>
    </form>
  )
}

/** 身份证 18 位校验(GB 11643 校验码) */
function isValidIdCard(v: string): boolean {
  if (!/^\d{17}[\dX]$/.test(v)) return false
  const W = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
  const codes = '10X98765432'
  let sum = 0
  for (let i = 0; i < 17; i++) sum += Number(v[i]) * W[i]
  return codes[sum % 11] === v[17]
}

/** checklist 值解析: JSON Record<检查项, 是|否> */
function parseChecklist(v: string): Record<string, string> {
  if (!v) return {}
  try {
    const o = JSON.parse(v)
    return typeof o === 'object' && o ? (o as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** 语音输入按钮(Web Speech API, 仅部分浏览器支持) */
function MicButton({ onText }: { onText: (t: string) => void }) {
  const [recording, setRecording] = useState(false)
  const SR = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
  const supported = !!(SR.SpeechRecognition || SR.webkitSpeechRecognition)
  if (!supported) return null

  const toggle = () => {
    if (recording) {
      setRecording(false)
      return
    }
    const Ctor = (SR.SpeechRecognition || SR.webkitSpeechRecognition) as new () => {
      lang: string
      onresult: (e: { results: { 0: { transcript: string } }[] }) => void
      onend: () => void
      onerror: () => void
      start: () => void
      stop: () => void
    }
    const rec = new Ctor()
    rec.lang = 'zh-CN'
    rec.onresult = (e) => {
      const text = Array.from(e.results as unknown as { 0: { transcript: string } }[])
        .map((r) => r[0].transcript)
        .join('')
      onText(text)
    }
    rec.onend = () => setRecording(false)
    rec.onerror = () => setRecording(false)
    rec.start()
    setRecording(true)
  }

  return (
    <button type="button" onClick={toggle} className="text-xs text-muted-foreground transition hover:text-emerald-600">
      {recording ? '🔴 录音中…点击停止' : '🎙️ 语音输入'}
    </button>
  )
}

/** 图片字段: 调用相机/相册 + 可选烧录时间/定位水印(防作假) */
function ImageUploadField({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string
  onChange: (v: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const watermark = field.watermark !== false
  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture={watermark ? 'environment' : undefined}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) handleImage(f)
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? '处理中…' : value ? '重新拍摄/选择' : watermark ? '拍照上传(自动加时间地点水印)' : '选择图片'}
      </Button>
      {value && <img src={value} alt="" className="max-h-48 w-full rounded-lg border object-contain" />}

      {busy && <p className="text-xs text-muted-foreground">正在处理图片并生成水印…</p>}
    </div>
  )

  async function handleImage(file: File) {
    setBusy(true)
    try {
      const coords = watermark ? await getCoords().catch(() => null) : null
      const dataUrl = await watermarkImage(file, watermark, coords)
      onChange(dataUrl)
    } catch {
      toast.error('图片处理失败,请重试')
    } finally {
      setBusy(false)
    }
  }
}

/** 获取定位(2.5s 超时/拒绝授权则跳过) */
function getCoords(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('no geo'))
    const timer = setTimeout(() => reject(new Error('timeout')), 2500)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        clearTimeout(timer)
        reject(new Error('denied'))
      },
      { timeout: 2000 },
    )
  })
}

/** 压缩 + 烧录水印(时间 + 经纬度), 返回 dataURL */
async function watermarkImage(
  file: File,
  withWatermark: boolean,
  coords: { lat: number; lng: number } | null,
): Promise<string> {
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = rej
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image()
    im.onload = () => res(im)
    im.onerror = rej
    im.src = dataUrl
  })
  const maxW = 1080
  const scale = Math.min(1, maxW / img.width)
  const w = Math.round(img.width * scale)
  const h = Math.round(img.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)

  if (withWatermark) {
    const time = new Date().toLocaleString('zh-CN', { hour12: false })
    const loc = coords
      ? `${coords.lat >= 0 ? 'N' : 'S'}${Math.abs(coords.lat).toFixed(4)}° ${coords.lng >= 0 ? 'E' : 'W'}${Math.abs(coords.lng).toFixed(4)}°`
      : '位置未授权'
    const fs = Math.max(12, Math.round(w / 28))
    const barH = fs * 2.6
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.fillRect(0, h - barH, w, barH)
    ctx.fillStyle = '#ffffff'
    ctx.font = `${fs}px sans-serif`
    ctx.textBaseline = 'middle'
    ctx.fillText(time, fs * 0.6, h - barH / 2 - fs * 0.55)
    ctx.fillText(loc, fs * 0.6, h - barH / 2 + fs * 0.55)
  }
  return canvas.toDataURL('image/jpeg', 0.85)
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string
  onChange: (v: string) => void
}) {
  switch (field.type) {
    case 'textarea':
      return <Textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
    case 'number':
      return <Input type="number" value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
    case 'phone':
      return (
        <Input
          type="tel"
          inputMode="numeric"
          maxLength={11}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
          placeholder={field.placeholder ?? '请输入 11 位手机号'}
        />
      )
    case 'idcard':
      return (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase().slice(0, 18))}
          placeholder={field.placeholder ?? '请输入 18 位身份证号'}
          className="font-mono"
        />
      )
    case 'rating':
      return (
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} 星`}
              onClick={() => onChange(String(n))}
              className={`text-2xl leading-none transition-transform active:scale-90 ${Number(value) >= n ? 'text-amber-400' : 'text-muted-foreground/25 hover:text-muted-foreground/50'}`}
            >
              ★
            </button>
          ))}
          {value && <span className="ml-2 text-sm text-muted-foreground">{value} / 5</span>}
        </div>
      )
    case 'checklist': {
      const map = parseChecklist(value)
      const items = field.options ?? []
      return (
        <div className="space-y-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const all: Record<string, string> = {}
              for (const it of items) all[it] = '是'
              onChange(JSON.stringify(all))
            }}
          >
            一键全部「是」
          </Button>
          {items.map((it) => (
            <div key={it} className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
              <span className="min-w-0">{it}</span>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={map[it] === '是' ? 'default' : 'outline'}
                  className={`h-7 px-3 ${map[it] === '是' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}`}
                  onClick={() => onChange(JSON.stringify({ ...map, [it]: '是' }))}
                >
                  是
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={map[it] === '否' ? 'default' : 'outline'}
                  className={`h-7 px-3 ${map[it] === '否' ? 'bg-red-600 hover:bg-red-700' : ''}`}
                  onClick={() => onChange(JSON.stringify({ ...map, [it]: '否' }))}
                >
                  否
                </Button>
              </div>
            </div>
          ))}
          {items.length === 0 && <p className="text-xs text-muted-foreground">未配置检查项</p>}
        </div>
      )
    }
    case 'region':
      return <RegionField value={value} onChange={onChange} />
    case 'date':
      return <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} />
    case 'select':
      return (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((o) => (
              <SelectItem key={o} value={o}>{o}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    case 'radio':
      return (
        <div className="flex flex-wrap gap-3">
          {(field.options ?? []).map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name={field.id} checked={value === o} onChange={() => onChange(o)} /> {o}
            </label>
          ))}
        </div>
      )
    case 'checkbox': {
      const arr = value ? value.split(',') : []
      return (
        <div className="flex flex-wrap gap-3">
          {(field.options ?? []).map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={arr.includes(o)}
                onChange={(e) => {
                  const next = e.target.checked ? [...arr, o] : arr.filter((x) => x !== o)
                  onChange(next.join(','))
                }}
              />{' '}
              {o}
            </label>
          ))}
        </div>
      )
    }
    case 'signature':
      return <SignaturePad onChange={onChange} />
    case 'location':
      return <LocationField value={value} onChange={onChange} />
    case 'image':
      return <ImageUploadField field={field} value={value} onChange={onChange} />
    case 'file':
      return <p className="text-xs text-muted-foreground">该字段类型暂不支持在线填写</p>
    case 'text':
    default:
      return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
  }
}

/** 定位字段: 一键获取当前坐标 */
function LocationField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false)
  const onLocate = () => {
    setBusy(true)
    getCoords()
      .then(({ lat, lng }) => onChange(`${lat.toFixed(5)}, ${lng.toFixed(5)}`))
      .catch(() => toast.error('定位失败,请检查定位权限'))
      .finally(() => setBusy(false))
  }
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onLocate}>
        📍 {busy ? '定位中…' : '获取当前位置'}
      </Button>
      {value && <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs">{value}</p>}
    </div>
  )
}

/** 省市区字段: 三级联动选择(china-division 数据懒加载) */
function RegionField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [tree, setTree] = useState<RegionNode[] | null>(null)
  useEffect(() => {
    loadRegionTree()
      .then((t) => setTree(t))
      .catch(() => toast.error('省市区数据加载失败'))
  }, [])
  const parts = value ? value.split(' / ') : []
  const prov = tree?.find((p) => p.name === parts[0])
  const city = prov?.children?.find((c) => c.name === parts[1])
  if (!tree) return <p className="text-xs text-muted-foreground">省市区数据加载中…</p>
  return (
    <div className="grid grid-cols-3 gap-2">
      <Select
        value={parts[0] ?? ''}
        onValueChange={(v) => onChange(v)}
      >
        <SelectTrigger><SelectValue placeholder="省" /></SelectTrigger>
        <SelectContent>
          {tree.map((p) => (
            <SelectItem key={p.code} value={p.name}>{p.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={parts[1] ?? ''}
        onValueChange={(v) => onChange(`${parts[0]} / ${v}`)}
        disabled={!prov}
      >
        <SelectTrigger><SelectValue placeholder="市" /></SelectTrigger>
        <SelectContent>
          {(prov?.children ?? []).map((c) => (
            <SelectItem key={c.code} value={c.name}>{c.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={parts[2] ?? ''}
        onValueChange={(v) => onChange(`${parts[0]} / ${parts[1]} / ${v}`)}
        disabled={!city}
      >
        <SelectTrigger><SelectValue placeholder="区县" /></SelectTrigger>
        <SelectContent>
          {(city?.children ?? []).map((a) => (
            <SelectItem key={a.code} value={a.name}>{a.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
