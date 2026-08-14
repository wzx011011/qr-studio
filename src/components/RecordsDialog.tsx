import { useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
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

  const renderValue = (v: unknown) => {
    const s = String(v)
    if (s.startsWith('data:image')) return '[签名]'
    return s.slice(0, 200) + (s.length > 200 ? '…' : '')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-hidden">
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>提交记录({stats.total})</DialogTitle>
          {records.length > 0 && (
            <Button size="sm" variant="outline" onClick={onExport}>
              <Download className="mr-1 h-3.5 w-3.5" /> 导出 CSV
            </Button>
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
                              renderValue(v)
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
