import { useEffect, useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell,
} from 'recharts'
import { getStats, type StatsData } from '@/api/codes'
import { ApiError } from '@/lib/http'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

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

  useEffect(() => {
    if (!open || !codeId) return
    setData(null)
    setErr('')
    getStats(codeId).then(setData).catch((e) => setErr(e instanceof ApiError ? e.message : '加载失败'))
  }, [open, codeId])

  const deviceData = data
    ? [
        { name: '移动端', value: data.device.mobile, color: '#059669' },
        { name: 'PC 端', value: data.device.pc, color: '#2563eb' },
      ].filter((d) => d.value > 0)
    : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>扫码统计</DialogTitle>
        </DialogHeader>
        {err ? (
          <p className="text-sm text-destructive">{err}</p>
        ) : !data ? (
          <div className="flex justify-center py-8">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              总扫码 <span className="text-lg font-bold text-foreground">{data.total}</span> 次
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
              <p className="py-6 text-center text-sm text-muted-foreground">暂无扫码记录</p>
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
                <p className="text-xs text-muted-foreground">地域分布(近30天扫码)</p>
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
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
