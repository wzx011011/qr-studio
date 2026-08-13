import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { getRecords, exportRecordsCsv, type FormRecord } from '@/api/codes'
import type { FormField } from '@/types/qr'
import { ApiError } from '@/lib/http'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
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

  useEffect(() => {
    if (!open || !codeId) return
    setLoading(true)
    setErr('')
    getRecords(codeId)
      .then(({ records }) => setRecords(records))
      .catch((e) => setErr(e instanceof ApiError ? e.message : '加载失败'))
      .finally(() => setLoading(false))
  }, [open, codeId])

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

  const labelOf = (id: string) => fields.find((f) => f.id === id)?.label ?? id

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-hidden">
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>提交记录({records.length})</DialogTitle>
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
          <div className="max-h-[60vh] space-y-2 overflow-auto">
            {records.map((r) => (
              <div key={r.id} className="rounded-lg border p-3 text-sm">
                <p className="mb-1.5 text-xs text-muted-foreground">
                  {new Date(r.createdAt * 1000).toLocaleString()}
                </p>
                <dl className="space-y-0.5">
                  {Object.entries(r.data).map(([k, v]) => (
                    <div key={k} className="flex gap-2">
                      <dt className="shrink-0 text-muted-foreground">{labelOf(k)}:</dt>
                      <dd className="min-w-0 break-all">
                        {String(v).startsWith('data:image')
                          ? '[签名]'
                          : String(v).slice(0, 200) + (String(v).length > 200 ? '…' : '')}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
