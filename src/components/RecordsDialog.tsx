import { useEffect, useMemo, useState } from 'react'
import { Download, Printer, Search } from 'lucide-react'
import { toast } from 'sonner'
import { getRecords, exportRecordsCsv, redeemRecord, type FormRecord } from '@/api/codes'
import type { FormField } from '@/types/qr'
import { ApiError } from '@/lib/http'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

export default function RecordsDialog({
  codeId,
  fields,
  open,
  onOpenChange,
}: {
  codeId: string
  fields: FormField[]
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const [records, setRecords] = useState<FormRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open || !codeId) return
    setLoading(true)
    setErr('')
    setQuery('')
    getRecords(codeId)
      .then(({ records }) => setRecords(records))
      .catch((e) => setErr(e instanceof ApiError ? e.message : '加载失败'))
      .finally(() => setLoading(false))
  }, [open, codeId])

  const labelOf = (id: string) => fields.find((f) => f.id === id)?.label ?? id

  // 搜索过滤:匹配任意字段值(不区分大小写)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return records
    return records.filter((r) =>
      Object.values(r.data).some((v) => String(v).toLowerCase().includes(q)),
    )
  }, [records, query])

  // 统计:总数 + 今日 + 近7天趋势
  const stats = useMemo(() => {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const todayTs = Math.floor(todayStart.getTime() / 1000)
    const weekTs = todayTs - 6 * 86400
    const today = records.filter((r) => r.createdAt >= todayTs).length
    const week = records.filter((r) => r.createdAt >= weekTs).length
    return { total: records.length, today, week }
  }, [records])

  const onExport = async () => {
    try {
      const blob = await exportRecordsCsv(codeId)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `records-${codeId}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('已导出 CSV')
    } catch {
      toast.error('导出失败')
    }
  }

  const renderValue = (v: unknown, ft?: string) => {
    const s = fmtValue(v, ft)
    return s.slice(0, 200) + (s.length > 200 ? '…' : '')
  }

  /** 打印(汇总表格或单条详情),免依赖 print CSS 方案 */
  const dataFields = useMemo(() => fields.filter((f) => f.type !== 'heading'), [fields])

  const printHtml = (html: string, title: string) => {
    const w = window.open('', '_blank')
    if (!w) {
      toast.error('请允许弹窗后重试')
      return
    }
    w.document.write(
      `<html><head><title>${escapeHtml(title)}</title><style>@page{size:A4;margin:12mm}body{font-family:sans-serif;font-size:12px;color:#111}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #bbb;padding:5px 6px;text-align:left;vertical-align:top;word-break:break-all}th{background:#f2f4f6}.meta{color:#666;font-size:11px}.detail{width:100%}.detail td{border:none;padding:3px 6px}.detail td.k{width:110px;color:#555;background:#f7f7f7;border:1px solid #ddd}.num{font-weight:700}.rec{page-break-inside:avoid;border:1px solid #ccc;padding:8px;margin-top:8px}</style></head><body>${html}<script>window.onload=function(){window.print()}<\/script></body></html>`,
    )
    w.document.close()
  }

  const printSummary = () => {
    const head = ['序号', '时间', ...dataFields.map((f) => f.label), '核销']
      .map((h) => `<th>${escapeHtml(h)}</th>`)
      .join('')
    const rows = filtered
      .map((r) => {
        const tds = [
          `<td class="num">${r.serial ?? ''}</td>`,
          `<td>${escapeHtml(new Date(r.createdAt * 1000).toLocaleString())}</td>`,
          ...dataFields.map((f) => `<td>${escapeHtml(fmtValue(r.data[f.id], f.type))}</td>`),
          `<td>${r.redeemed ? '已核销' : ''}</td>`,
        ].join('')
        return `<tr>${tds}</tr>`
      })
      .join('')
    printHtml(
      `<h3>提交记录汇总(${filtered.length} 条)</h3><p class="meta">打印时间 ${new Date().toLocaleString()}</p><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`,
      '提交记录汇总',
    )
  }

  const printOne = (r: FormRecord) => {
    const rows = Object.entries(r.data)
      .map(
        ([k, v]) =>
          `<tr><td class="k">${escapeHtml(labelOf(k))}</td><td>${escapeHtml(fmtValue(v, fields.find((f) => f.id === k)?.type))}</td></tr>`,
      )
      .join('')
    printHtml(
      `<h3>提交记录 #${r.serial ?? ''}</h3><p class="meta">${new Date(r.createdAt * 1000).toLocaleString()} · ${r.redeemed ? '已核销' : '未核销'}</p><table class="detail">${rows}</table>`,
      `提交记录 ${r.serial ?? ''}`,
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-hidden">
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>提交记录({stats.total})</DialogTitle>
          {records.length > 0 && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={printSummary}>
                <Printer className="mr-1 h-3.5 w-3.5" /> 打印
              </Button>
              <Button size="sm" variant="outline" onClick={onExport}>
                <Download className="mr-1 h-3.5 w-3.5" /> 导出 CSV
              </Button>
            </div>
          )}
        </DialogHeader>

        {err ? (
          <p className="text-sm text-destructive">{err}</p>
        ) : loading ? (
          <div className="flex justify-center py-8">
            <Spinner className="h-6 w-6" />
          </div>
        ) : records.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">暂无提交记录</p>
        ) : (
          <>
            {/* 统计 + 搜索 */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="text-muted-foreground">共 <b className="text-foreground">{stats.total}</b> 条</span>
                <span className="text-muted-foreground">今日 <b className="text-emerald-600">{stats.today}</b></span>
                <span className="text-muted-foreground">近7天 <b className="text-foreground">{stats.week}</b></span>
                {query && <span className="text-muted-foreground">筛选 <b className="text-foreground">{filtered.length}</b></span>}
              </div>
              <div className="relative ml-auto">
                <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索内容..."
                  className="h-8 w-48 pl-7 text-sm"
                />
              </div>
            </div>

            {/* 记录列表 */}
            <div className="max-h-[58vh] space-y-2 overflow-auto">
              {filtered.map((r) => (
                <div key={r.id} className="rounded-lg border p-3 text-sm">
                  <div className="mb-1.5 flex items-center gap-2 text-xs">
                    {r.serial != null && (
                      <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${r.redeemed ? 'bg-muted text-muted-foreground line-through' : 'bg-emerald-100 text-emerald-700'}`}>
                        #{r.serial}
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      {new Date(r.createdAt * 1000).toLocaleString()}
                    </span>
                    {r.redeemed ? (
                      <span className="text-emerald-600">已核销</span>
                    ) : (
                      <Button
                        size="sm" variant="outline"
                        className="ml-auto h-6 px-2 text-[11px]"
                        onClick={async () => {
                          try {
                            await redeemRecord(codeId, r.id)
                            setRecords((rs) => rs.map((x) => (x.id === r.id ? { ...x, redeemed: 1 } : x)))
                            toast.success(`凭证 #${r.serial ?? ''} 已核销`)
                          } catch (e) {
                            toast.error(e instanceof ApiError ? e.message : '核销失败')
                          }
                        }}
                      >
                        核销
                      </Button>
                    )}
                    <Button
                      size="sm" variant="ghost"
                      className="h-6 w-6 p-0 text-muted-foreground"
                      aria-label="打印本条"
                      onClick={() => printOne(r)}
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <dl className="space-y-0.5">
                    {Object.entries(r.data).map(([k, v]) => {
                      const ft = fields.find((f) => f.id === k)?.type
                      const s = String(v)
                      const isPhoto = s.startsWith('data:image') && ft === 'image'
                      return (
                        <div key={k} className="flex gap-2">
                          <dt className="shrink-0 text-muted-foreground">{labelOf(k)}:</dt>
                          <dd className="min-w-0 break-all">
                            {isPhoto ? (
                              <img src={s} alt="" className="max-h-32 rounded-lg border" />
                            ) : (
                              renderValue(v, ft)
                            )}
                          </dd>
                        </div>
                      )
                    })}
                  </dl>
                </div>
              ))}
              {filtered.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">无匹配「{query}」的记录</p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** 按字段类型格式化值(展示与打印共用): 评分→星, checklist→全部正常/异常项, 图片→[照片] */
function fmtValue(v: unknown, ft?: string): string {
  const s = String(v ?? '')
  if (s.startsWith('data:image')) return ft === 'signature' ? '[签名]' : '[照片]'
  if (ft === 'rating') return (s && '★'.repeat(Number(s) || 0)) || s
  if (ft === 'checklist' && s.startsWith('{')) {
    try {
      const o = JSON.parse(s) as Record<string, string>
      const bad = Object.entries(o).filter(([, val]) => val !== '是')
      return bad.length ? `异常(${bad.length}): ${bad.map(([k]) => k).join('、')}` : '全部正常'
    } catch {
      return s
    }
  }
  return s
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}
