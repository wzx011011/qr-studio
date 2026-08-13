import { useState } from 'react'
import { toast } from 'sonner'
import { submitForm } from '@/api/share'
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
}: {
  def: FormDefinition | null
  code: string
}) {
  const fields = def?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  const set = (id: string, v: string) => setValues((s) => ({ ...s, [id]: v }))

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
      await submitForm(code, values)
      setDone(true)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return <div className="py-8 text-center text-emerald-600">✓ 提交成功,感谢您的填写</div>
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {fields.map((f) => (
        <div key={f.id} className="space-y-1.5">
          <Label>
            {f.label}
            {f.required && <span className="ml-0.5 text-destructive">*</span>}
          </Label>
          <FieldInput field={f} value={values[f.id] ?? ''} onChange={(v) => set(f.id, v)} />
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
    case 'image':
    case 'file':
      return <p className="text-xs text-muted-foreground">该字段类型暂不支持在线填写</p>
    case 'text':
    default:
      return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={field.placeholder} />
  }
}
