import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react'
import type { FormDefinition, FormField, FormFieldType } from '@/types/qr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const FIELD_TYPES: { value: FormFieldType; label: string }[] = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'radio', label: '单选' },
  { value: 'checkbox', label: '多选' },
  { value: 'select', label: '下拉' },
  { value: 'date', label: '日期' },
  { value: 'location', label: '定位' },
  { value: 'image', label: '拍照' },
  { value: 'signature', label: '手写签名' },
]

const genId = () => 'f' + Math.random().toString(36).slice(2, 9)

export default function FormDesigner({
  value,
  onChange,
}: {
  value: FormDefinition
  onChange: (d: FormDefinition) => void
}) {
  const fields = value.fields ?? []
  const update = (next: FormField[]) => onChange({ fields: next, settings: value.settings })

  const setSettings = (p: Partial<NonNullable<FormDefinition['settings']>>) =>
    onChange({ fields: value.fields, settings: { ...value.settings, ...p } })
  const settingsField = (key: 'startAt' | 'endAt'): string => {
    const v = value.settings?.[key]
    if (!v) return ''
    const d = new Date(v * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const add = (type: FormFieldType) =>
    update([...fields, { id: genId(), type, label: FIELD_TYPES.find((f) => f.value === type)!.label, required: false }])
  const remove = (id: string) => update(fields.filter((f) => f.id !== id))
  const patch = (id: string, p: Partial<FormField>) => update(fields.map((f) => (f.id === id ? { ...f, ...p } : f)))
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= fields.length) return
    const next = [...fields]
    ;[next[i], next[j]] = [next[j], next[i]]
    update(next)
  }

  return (
    <div className="space-y-4">
      {fields.length === 0 && (
        <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
          还没有字段,从下方添加
        </p>
      )}
      {fields.map((f, i) => (
        <div key={f.id} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <Input
              value={f.label}
              onChange={(e) => patch(f.id, { label: e.target.value })}
              placeholder="字段标题"
              className="flex-1"
            />
            <Select value={f.type} onValueChange={(v) => patch(f.id, { type: v as FormFieldType })}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FIELD_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="icon" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0}>
              <ChevronUp className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" onClick={() => move(i, 1)} disabled={i === fields.length - 1}>
              <ChevronDown className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(f.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          {(f.type === 'text' || f.type === 'textarea' || f.type === 'number') && (
            <Input
              value={f.placeholder ?? ''}
              onChange={(e) => patch(f.id, { placeholder: e.target.value })}
              placeholder="提示文字(可选)"
              className="h-8 text-sm"
            />
          )}
          {(f.type === 'radio' || f.type === 'checkbox' || f.type === 'select') && (
            <Input
              value={(f.options ?? []).join(', ')}
              onChange={(e) => patch(f.id, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              placeholder="选项,用英文逗号分隔(如:选项一, 选项二)"
              className="text-sm"
            />
          )}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch id={`req-${f.id}`} checked={!!f.required} onCheckedChange={(v) => patch(f.id, { required: v })} />
              <Label htmlFor={`req-${f.id}`} className="cursor-pointer text-sm font-normal">必填</Label>
            </div>
            {f.type === 'image' && (
              <>
                <div className="flex items-center gap-2">
                  <Switch
                    id={`wm-${f.id}`}
                    checked={f.watermark !== false}
                    onCheckedChange={(v) => patch(f.id, { watermark: v })}
                  />
                  <Label htmlFor={`wm-${f.id}`} className="cursor-pointer text-sm font-normal">时间地点水印(防作假)</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id={`air-${f.id}`}
                    checked={!!f.aiReview}
                    onCheckedChange={(v) => patch(f.id, { aiReview: v || undefined })}
                  />
                  <Label htmlFor={`air-${f.id}`} className="cursor-pointer text-sm font-normal">AI 图片审核</Label>
                </div>
              </>
            )}
          </div>
        </div>
      ))}

      <div className="flex flex-wrap gap-2">
        {FIELD_TYPES.map((t) => (
          <Button key={t.value} size="sm" variant="outline" onClick={() => add(t.value)}>
            <Plus className="mr-1 h-3.5 w-3.5" /> {t.label}
          </Button>
        ))}
      </div>

      {/* 填写规则(后端校验) */}
      <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
        <p className="text-xs font-medium text-muted-foreground">填写规则(可选)</p>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">每日限填次数</Label>
            <Input
              type="number" min={1}
              placeholder="不限"
              value={value.settings?.maxPerDay ?? ''}
              onChange={(e) => setSettings({ maxPerDay: e.target.value ? Number(e.target.value) : undefined })}
              className="h-8"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">落地页展示记录</Label>
            <Select
              value={value.settings?.publicRecords ?? 'off'}
              onValueChange={(v) => setSettings({ publicRecords: v as 'off' | 'summary' | 'detail' })}
            >
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="off">不展示</SelectItem>
                <SelectItem value="summary">仅时间序号</SelectItem>
                <SelectItem value="detail">含内容摘要</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">开始时间</Label>
            <Input
              type="datetime-local"
              value={settingsField('startAt')}
              onChange={(e) => setSettings({ startAt: e.target.value ? Math.floor(new Date(e.target.value).getTime() / 1000) : undefined })}
              className="h-8"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">截止时间</Label>
            <Input
              type="datetime-local"
              value={settingsField('endAt')}
              onChange={(e) => setSettings({ endAt: e.target.value ? Math.floor(new Date(e.target.value).getTime() / 1000) : undefined })}
              className="h-8"
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="once-per-user"
            checked={!!value.settings?.oncePerUser}
            onCheckedChange={(v) => setSettings({ oncePerUser: v || undefined })}
          />
          <Label htmlFor="once-per-user" className="cursor-pointer text-sm font-normal">每人仅可提交一次(按网络防重复)</Label>
        </div>
      </div>
    </div>
  )
}
