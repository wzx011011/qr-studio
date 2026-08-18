import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell,
} from 'recharts'
import { getStats, exportScansCsv, type StatsData } from '@/api/codes'
import { ApiError } from '@/lib/http'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

const toDateInput = (ts: number) => {
  const d = new Date(ts * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export default function CodeStatsDialog({
  codeId,
  open,
  onOpenChange,
}: {
  codeId: string
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const [data, setData] = useState<StatsData | null>(null)
  const [err, setErr] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!open || !codeId) return
    setData(null)
    setErr('')
    getStats(codeId, from || to ? { from: from || undefined, to: to || undefined } : undefined)
      .then(setData)
      .catch((e) => setErr(e instanceof ApiError ? e.message : '加载失败'))
  }, [open, codeId, from, to])

  const onExport = async () => {
    setExporting(true)
    try {
      const blob = await exportScansCsv(codeId, from || to ? { from: from || undefined, to: to || undefined } : undefined)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `scans-${codeId}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('已导出扫码明细')
    } catch {
      toast.error('导出失败')
    } finally {
      setExporting(false)
    }
  }

  const deviceData = data
    ? [
        { name: '移动端', value: data.device.mobile, color: '#059669' },
        { name: 'PC 端', value: data.device.pc, color: '#2563eb' },
      ].filter((d) => d.value > 0)
    : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-lg overflow-auto">
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>扫码统计</DialogTitle>
          {data && data.total > 0 && (
            <Button size="sm" variant="outline" disabled={exporting} onClick={onExport}>
              <Download className="mr-1 h-3.5 w-3.5" /> {exporting ? '导出中…' : '导出明细'}
            </Button>
          )}
        </DialogHeader>
        {err ? (
          <p className="text-sm text-destructive">{err}</p>
        ) : !data ? (
          <div className="flex justify-center py-8">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* 自定义时间区间 */}
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <p className="mb-1 text-[10px] text-muted-foreground">开始日期</p>
                <Input type="date" className="h-8 w-36 text-xs" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <p className="mb-1 text-[10px] text-muted-foreground">结束日期</p>
                <Input type="date" className="h-8 w-36 text-xs" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
              {(from || to) && (
                <Button size="sm" variant="ghost" className="h-8" onClick={() => { setFrom(''); setTo('') }}>
                  近30天
                </Button>
              )}
              {!from && !to && data.from && (
                <p className="pb-1.5 text-[10px] text-muted-foreground">
                  {toDateInput(data.from)} ~ {toDateInput(data.to ?? Math.floor(Date.now() / 1000))}
                </p>
              )}
            </div>

            <p className="text-sm text-muted-foreground">
              总扫码 <span className="text-lg font-bold text-foreground">{data.total}</span> 次
              {typeof data.uniqueVisitors === 'number' && (
                <>
                  {' '}· 去重约 <span className="font-bold text-foreground">{data.uniqueVisitors}</span> 人
                </>
              )}
            </p>

            {data.daily.length > 0 ? (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.daily} margin={{ top: 5, right: 10, bottom: 5, left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis dataKey="d" fontSize={10} tickFormatter={(v: string) => v.slice(5)} />
                    <YAxis allowDecimals={false} fontSize={10} />
                    <Tooltip />
                    <Line type="monotone" dataKey="c" stroke="#059669" strokeWidth={2} name="扫码次数" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">该区间暂无扫码记录</p>
            )}

            {deviceData.length > 0 && (
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={deviceData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={50} label>
                      {deviceData.map((d) => (
                        <Cell key={d.name} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            {(data.cities ?? []).length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">地域分布</p>
                {(data.cities ?? []).map((c) => {
                  const max = data.cities[0].c || 1
                  return (
                    <div key={c.city} className="flex items-center gap-2 text-xs">
                      <span className="w-20 shrink-0 truncate">{c.city}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded bg-muted">
                        <div className="h-2 rounded bg-emerald-600" style={{ width: `${Math.max(4, (c.c / max) * 100)}%` }} />
                      </div>
                      <span className="w-8 shrink-0 text-right text-muted-foreground">{c.c}</span>
                    </div>
                  )
                })}
              </div>
            )}

            {(data.details ?? []).length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">最近扫码(前 100 条)</p>
                <div className="max-h-40 space-y-0.5 overflow-auto rounded-lg border p-2 text-xs">
                  {(data.details ?? []).map((d, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 text-muted-foreground">
                      <span>{new Date(d.at * 1000).toLocaleString('zh-CN', { hour12: false })}</span>
                      <span>{d.city || '未知地域'}</span>
                      <span>{d.device}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
