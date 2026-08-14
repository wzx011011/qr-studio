import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import QRCodeStyling from 'qr-code-styling'
import { Copy, Trash2, Pencil, ExternalLink, BarChart3, ListChecks, QrCode as QrIcon } from 'lucide-react'
import { toast } from 'sonner'
import { listCodes, deleteCode, type QrRecord } from '@/api/codes'
import { getShareUrl } from '@/lib/share'
import { ApiError } from '@/lib/http'
import { useAuth } from '@/context/AuthContext'
import { CONTENT_TYPE_LABELS, type FormDefinition, type FormField } from '@/types/qr'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'
import CodeStatsDialog from '@/components/CodeStatsDialog'
import RecordsDialog from '@/components/RecordsDialog'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

function QRThumb({ value }: { value: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const qr = new QRCodeStyling({ width: 120, height: 120, data: value || ' ', margin: 2 })
    el.innerHTML = ''
    qr.append(el)
  }, [value])
  return <div ref={ref} className="h-[120px] w-[120px] shrink-0" />
}

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [codes, setCodes] = useState<QrRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [batchFilter, setBatchFilter] = useState<string | null>(null)
  const [statsId, setStatsId] = useState<string | null>(null)
  const [recordsId, setRecordsId] = useState<string | null>(null)
  const [recordsFields, setRecordsFields] = useState<FormField[]>([])

  useEffect(() => {
    listCodes()
      .then(({ codes }) => setCodes(codes))
      .catch((e) => toast.error(e instanceof ApiError ? e.message : '加载失败'))
      .finally(() => setLoading(false))
  }, [])

  // 批次分组(批量生成的码带 batchId)
  const batches = useMemo(() => {
    const map = new Map<string, QrRecord[]>()
    for (const c of codes) {
      if (!c.batchId) continue
      const arr = map.get(c.batchId) ?? []
      arr.push(c)
      map.set(c.batchId, arr)
    }
    return Array.from(map.entries())
      .map(([batchId, items]) => ({
        batchId,
        count: items.length,
        createdAt: items[0]?.createdAt ?? 0,
      }))
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [codes])

  const filteredCodes = useMemo(
    () => (batchFilter ? codes.filter((c) => c.batchId === batchFilter) : codes),
    [codes, batchFilter],
  )

  const onCopy = async (c: QrRecord) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(c.shareCode))
      toast.success('分享链接已复制')
    } catch {
      toast.error('复制失败')
    }
  }

  const onDelete = async (c: QrRecord) => {
    if (!window.confirm(`删除「${c.title || CONTENT_TYPE_LABELS[c.type]}」?此操作不可撤销。`)) return
    try {
      await deleteCode(c.id)
      setCodes((cs) => cs.filter((x) => x.id !== c.id))
      toast.success('已删除')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '删除失败')
    }
  }

  const onEdit = (c: QrRecord) => {
    sessionStorage.setItem('qr-studio-edit', JSON.stringify(c))
    navigate('/')
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">
            我的码
            <span className="ml-2 text-sm font-normal text-muted-foreground">{user?.name}</span>
          </h1>
          <Button onClick={() => navigate('/')} className="bg-emerald-600 hover:bg-emerald-700">
            <QrIcon className="mr-1.5 h-4 w-4" /> 新建二维码
          </Button>
        </div>

        {loading ? (
          <p className="py-20 text-center text-muted-foreground">加载中…</p>
        ) : codes.length === 0 ? (
          <div className="rounded-xl border border-dashed py-20 text-center">
            <QrIcon className="mx-auto h-10 w-10 text-muted-foreground/40" />
            <p className="mt-3 text-muted-foreground">还没有创建任何码</p>
            <Button onClick={() => navigate('/')} className="mt-4 bg-emerald-600 hover:bg-emerald-700">
              去创建第一个
            </Button>
          </div>
        ) : (
          <>
          {batches.length > 0 && (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-2 p-3">
                <span className="text-xs text-muted-foreground">批次:</span>
                <Button
                  size="sm"
                  variant={!batchFilter ? 'default' : 'outline'}
                  className={!batchFilter ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                  onClick={() => setBatchFilter(null)}
                >
                  全部({codes.length})
                </Button>
                {batches.map((b) => (
                  <Button
                    key={b.batchId}
                    size="sm"
                    variant={batchFilter === b.batchId ? 'default' : 'outline'}
                    className={batchFilter === b.batchId ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                    onClick={() => setBatchFilter(batchFilter === b.batchId ? null : b.batchId)}
                  >
                    {b.batchId.slice(0, 6)}({b.count})
                  </Button>
                ))}
              </CardContent>
            </Card>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCodes.map((c) => (
              <Card key={c.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex gap-3">
                    <QRThumb value={getShareUrl(c.shareCode)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.title || CONTENT_TYPE_LABELS[c.type]}</p>
                      <p className="text-xs text-muted-foreground">
                        {CONTENT_TYPE_LABELS[c.type]} · 扫码 {c.scanCount} 次
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {new Date(c.createdAt * 1000).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => onCopy(c)}>
                      <Copy className="mr-1 h-3.5 w-3.5" /> 链接
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/share/${c.shareCode}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="mr-1 h-3.5 w-3.5" /> 查看
                      </a>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => onEdit(c)}>
                      <Pencil className="mr-1 h-3.5 w-3.5" /> 编辑
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setStatsId(c.id)}>
                      <BarChart3 className="mr-1 h-3.5 w-3.5" /> 统计
                    </Button>
                    {c.type === 'form' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const def = c.content as unknown as FormDefinition | null
                          setRecordsFields(def?.fields ?? [])
                          setRecordsId(c.id)
                        }}
                      >
                        <ListChecks className="mr-1 h-3.5 w-3.5" /> 记录
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => onDelete(c)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          </>
        )}
      </main>
      <CodeStatsDialog codeId={statsId || ''} open={!!statsId} onOpenChange={(v) => !v && setStatsId(null)} />
      <RecordsDialog codeId={recordsId || ''} fields={recordsFields} open={!!recordsId} onOpenChange={(v) => !v && setRecordsId(null)} />
      <Footer />
    </div>
  )
}
