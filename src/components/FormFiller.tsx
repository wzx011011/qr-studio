import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { submitForm, aiFill } from '@/api/share'
import { ApiError } from '@/lib/http'
import type { FormDefinition, FormField } from '@/types/qr'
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
  const [aiBusy, setAiBusy] = useState(false)

  const set = (id: string, v: string) => setValues((s) => ({ ...s, [id]: v }))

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
      if (f.required && !values[f.id]) {
        toast.error(`「${f.label}」为必填项`)
        return
      }
    }
    setSubmitting(true)
    try {
      const res = await submitForm(code, values)
      setSerial(res.serial ?? null)
      setDone(true)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <div className="py-6 text-center">
        <p className="text-3xl">✅</p>
        <p className="mt-2 font-medium text-emerald-600">提交成功，感谢您的填写</p>
        {serial != null && (
          <div className="mt-3 rounded-lg border border-dashed border-emerald-300 bg-emerald-50 p-3">
            <p className="text-xs text-emerald-700">您的凭证号(请截图保存)</p>
            <p className="font-mono text-2xl font-bold tracking-widest text-emerald-700">#{serial}</p>
          </div>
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
      {fields.map((f) => (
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
      ))}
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
