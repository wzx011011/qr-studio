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
  { value: 'phone', label: '手机号' },
  { value: 'idcard', label: '身份证' },
  { value: 'radio', label: '单选' },
  { value: 'checkbox', label: '多选' },
  { value: 'select', label: '下拉' },
  { value: 'region', label: '省市区' },
  { value: 'date', label: '日期' },
  { value: 'rating', label: '评分' },
  { value: 'checklist', label: '检查项' },
  { value: 'location', label: '定位' },
  { value: 'image', label: '拍照' },
  { value: 'signature', label: '手写签名' },
  { value: 'heading', label: '分组标题' },
]

/** 可作为显隐规则条件的字段类型(值可枚举) */
const CONDITION_TYPES: FormFieldType[] = ['radio', 'select']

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
  // 可作显隐条件的字段(单选/下拉)
  const conditionFields = fields.filter((f) => CONDITION_TYPES.includes(f.type) && (f.options ?? []).length > 0)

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
          {f.type === 'checklist' && (
            <Input
              value={(f.options ?? []).join(', ')}
              onChange={(e) => patch(f.id, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              placeholder="检查项,用英文逗号分隔(如:门锁完好, 灭火器在位, 通道畅通)"
              className="text-sm"
            />
          )}
          {f.type === 'heading' && (
            <Input
              value={f.placeholder ?? ''}
              onChange={(e) => patch(f.id, { placeholder: e.target.value })}
              placeholder="分组说明文字(可选)"
              className="h-8 text-sm"
            />
          )}
          {/* 显隐规则: 仅单选/下拉字段可作条件 */}
          {f.type !== 'heading' && conditionFields.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/40 px-2 py-1.5">
              <span className="text-xs text-muted-foreground">显示条件:</span>
              <Select
                value={f.visibleWhen?.field ?? 'always'}
                onValueChange={(v) => {
                  if (v === 'always') return patch(f.id, { visibleWhen: undefined })
                  const cond = fields.find((x) => x.id === v)
                  patch(f.id, { visibleWhen: { field: v, option: cond?.options?.[0] ?? '' } })
                }}
              >
                <SelectTrigger className="h-7 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="always">始终显示</SelectItem>
                  {conditionFields.map((c) => (
                    <SelectItem key={c.id} value={c.id}>当「{c.label}」为…</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {f.visibleWhen && (
                <Select
                  value={f.visibleWhen.option}
                  onValueChange={(v) => patch(f.id, { visibleWhen: { ...f.visibleWhen!, option: v } })}
                >
                  <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(fields.find((x) => x.id === f.visibleWhen?.field)?.options ?? []).map((o) => (
                      <SelectItem key={o} value={o}>{o}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
          <div className="flex items-center gap-4">
            {f.type !== 'heading' && (
              <div className="flex items-center gap-2">
                <Switch id={`req-${f.id}`} checked={!!f.required} onCheckedChange={(v) => patch(f.id, { required: v })} />
                <Label htmlFor={`req-${f.id}`} className="cursor-pointer text-sm font-normal">必填</Label>
              </div>
            )}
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
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">提交后行为</p>
          <div className="space-y-1.5">
            <Label className="text-xs">成功提示文案</Label>
            <Input
              placeholder='默认"提交成功，感谢您的填写"'
              value={value.settings?.afterSubmitText ?? ''}
              onChange={(e) => setSettings({ afterSubmitText: e.target.value || undefined })}
              className="h-8"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">提交后跳转(活码码号或 https 链接,可选)</Label>
            <Input
              placeholder="如另一个活码的码号,或 https://example.com/thanks"
              value={value.settings?.afterSubmitLink ?? ''}
              onChange={(e) => setSettings({ afterSubmitLink: e.target.value || undefined })}
              className="h-8"
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="continuous-mode"
              checked={!!value.settings?.continuous}
              onCheckedChange={(v) => setSettings({ continuous: v || undefined })}
            />
            <Label htmlFor="continuous-mode" className="cursor-pointer text-sm font-normal">连续收表(提交后自动清空,继续收下一位)</Label>
          </div>
        </div>
      </div>
    </div>
  )
}
