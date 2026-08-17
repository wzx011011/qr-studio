import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import QRCodeStyling from 'qr-code-styling'
import { Copy, Trash2, Pencil, ExternalLink, BarChart3, ListChecks, QrCode as QrIcon, UserPlus, KeyRound, X, Palette } from 'lucide-react'
import { toast } from 'sonner'
import { listCodes, deleteCode, listCollaborators, addCollaborator, removeCollaborator, type QrRecord, type Collaborator } from '@/api/codes'
import { getApiKey } from '@/api/auth'
import { getShareUrl } from '@/lib/share'
import { setHandoff } from '@/lib/beautify-store'
import { DEFAULT_STYLE } from '@/types/qr'
import { ApiError } from '@/lib/http'
import { useAuth } from '@/context/AuthContext'
import { CONTENT_TYPE_LABELS, type FormDefinition, type FormField } from '@/types/qr'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'
import CodeStatsDialog from '@/components/CodeStatsDialog'
import RecordsDialog from '@/components/RecordsDialog'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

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
  const [folderFilter, setFolderFilter] = useState<string | null>(null)
  const [statsId, setStatsId] = useState<string | null>(null)
  const [recordsId, setRecordsId] = useState<string | null>(null)
  const [recordsFields, setRecordsFields] = useState<FormField[]>([])
  const [collabId, setCollabId] = useState<string | null>(null)
  const [apiOpen, setApiOpen] = useState(false)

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

  // 分区列表(folder)
  const folders = useMemo(() => {
    const set = new Set<string>()
    for (const c of codes) if (c.folder) set.add(c.folder)
    return Array.from(set)
  }, [codes])

  const filteredCodes = useMemo(
    () =>
      codes.filter(
        (c) =>
          (!batchFilter || c.batchId === batchFilter) &&
          (!folderFilter || c.folder === folderFilter),
      ),
    [codes, batchFilter, folderFilter],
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
          <div className="flex items-center gap-2">
            <Button onClick={() => navigate('/')} className="bg-emerald-600 hover:bg-emerald-700">
              <QrIcon className="mr-1.5 h-4 w-4" /> 新建二维码
            </Button>
            <Button variant="outline" onClick={() => setApiOpen(true)}>
              <KeyRound className="mr-1.5 h-4 w-4" /> API
            </Button>
          </div>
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

          {folders.length > 0 && (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-2 p-3">
                <span className="text-xs text-muted-foreground">分区:</span>
                <Button
                  size="sm"
                  variant={!folderFilter ? 'default' : 'outline'}
                  className={!folderFilter ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                  onClick={() => setFolderFilter(null)}
                >
                  全部分区
                </Button>
                {folders.map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={folderFilter === f ? 'default' : 'outline'}
                    className={folderFilter === f ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                    onClick={() => setFolderFilter(folderFilter === f ? null : f)}
                  >
                    {f}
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
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        // 直接进美化编辑器改样式,保存即 PATCH 回该活码
                        setHandoff({
                          payload: getShareUrl(c.shareCode),
                          style: { ...DEFAULT_STYLE, ...(c.style ?? {}) },
                          codeId: c.id,
                          title: c.title ?? undefined,
                        })
                        navigate('/beautify')
                      }}
                    >
                      <Palette className="mr-1 h-3.5 w-3.5" /> 美化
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
                    {c.isOwner !== false && (
                      <Button size="sm" variant="outline" onClick={() => setCollabId(c.id)}>
                        <UserPlus className="mr-1 h-3.5 w-3.5" /> 协作
                      </Button>
                    )}
                    {c.isOwner !== false ? (
                      <Button size="sm" variant="outline" className="text-destructive" onClick={() => onDelete(c)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <span className="self-center text-[10px] text-muted-foreground">共享码</span>
                    )}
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
      <CollabDialog codeId={collabId || ''} open={!!collabId} onOpenChange={(v) => !v && setCollabId(null)} />
      <ApiKeyDialog open={apiOpen} onOpenChange={setApiOpen} />
      <Footer />
    </div>
  )
}

/** 协作者管理(仅属主) */
function CollabDialog({ codeId, open, onOpenChange }: { codeId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [list, setList] = useState<Collaborator[]>([])
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => {
    if (!codeId) return
    listCollaborators(codeId).then(({ collaborators }) => setList(collaborators)).catch(() => {})
  }
  useEffect(() => {
    if (open) { setEmail(''); load() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, codeId])

  const onAdd = async () => {
    if (!email.trim()) return
    setBusy(true)
    try {
      await addCollaborator(codeId, email.trim())
      toast.success('已添加协作者')
      setEmail('')
      load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }

  const onRemove = async (uid: string) => {
    try {
      await removeCollaborator(codeId, uid)
      load()
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '移除失败')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>协作管理</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input placeholder="协作者邮箱(需已注册)" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button size="sm" onClick={onAdd} disabled={busy || !email.trim()} className="bg-emerald-600 hover:bg-emerald-700">
              添加
            </Button>
          </div>
          {list.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">暂无协作者</p>
          ) : (
            <div className="space-y-2">
              {list.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-lg border p-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                  </div>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onRemove(c.id)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">协作者可在自己的「我的码」中查看并编辑此码,不能删除。</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** API Key 管理(开放API) */
function ApiKeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open && !key) {
      getApiKey().then(({ apiKey }) => setKey(apiKey)).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onRegen = async () => {
    if (!window.confirm('重新生成后旧 Key 立即失效,确定?')) return
    setBusy(true)
    try {
      const { apiKey } = await getApiKey(true)
      setKey(apiKey)
      toast.success('已重新生成')
    } catch {
      toast.error('生成失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>开放 API</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1.5 font-mono text-xs">{key || '生成中…'}</code>
            <Button size="sm" variant="outline" onClick={() => key && navigator.clipboard.writeText(key)}>复制</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={onRegen}>重新生成</Button>
          </div>
          <div className="rounded-lg bg-muted/50 p-3">
            <p className="mb-1.5 font-medium">调用示例(生码):</p>
            <pre className="overflow-x-auto text-xs leading-relaxed">{`curl -X POST https://qr.5945.top/api/open/codes \\
  -H "X-API-Key: ${key || 'YOUR_KEY'}" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"url","title":"示例","content":{"type":"url","url":"https://example.com"}}'`}</pre>
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            <li>POST /api/open/codes — 创建活码</li>
            <li>GET /api/open/codes — 列出我的码</li>
            <li>GET /api/open/codes/:id/stats — 单码统计</li>
            <li>表单码可配 Webhook,新提交自动 POST 到你的地址</li>
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}
