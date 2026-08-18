import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import QRCodeStyling from 'qr-code-styling'
import {
  Copy, Trash2, Pencil, ExternalLink, BarChart3, ListChecks, QrCode as QrIcon, UserPlus, KeyRound, X, Palette, Search, CheckSquare, FolderInput,
  Pin, PinOff, StickyNote, History as HistoryIcon, RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  listCodes, deleteCode, batchOps, updateCode, restoreCode, getOpLogs,
  listCollaborators, addCollaborator, removeCollaborator,
  type QrRecord, type Collaborator, type OpLog,
} from '@/api/codes'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const PAGE_SIZE = 48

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
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  // 搜索/筛选/排序(服务端)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [sort, setSort] = useState<'newest' | 'oldest' | 'scans' | 'title'>('newest')
  const [batchFilter, setBatchFilter] = useState<string | null>(null)
  const [folderFilter, setFolderFilter] = useState<string | null>(null)
  // 多选批量操作
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveFolder, setMoveFolder] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)

  const [statsId, setStatsId] = useState<string | null>(null)
  const [recordsId, setRecordsId] = useState<string | null>(null)
  const [recordsFields, setRecordsFields] = useState<FormField[]>([])
  const [collabId, setCollabId] = useState<string | null>(null)
  const [apiOpen, setApiOpen] = useState(false)
  // 回收站 / 操作日志
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashCodes, setTrashCodes] = useState<QrRecord[]>([])
  const [logsOpen, setLogsOpen] = useState(false)
  const [logs, setLogs] = useState<OpLog[]>([])

  const loadTrash = useCallback(() => {
    listCodes({ trash: true, pageSize: 100 })
      .then(({ codes }) => setTrashCodes(codes))
      .catch(() => {})
  }, [])

  const openLogs = useCallback(() => {
    setLogsOpen(true)
    getOpLogs()
      .then(({ logs }) => setLogs(logs))
      .catch(() => setLogs([]))
  }, [])

  const onRestore = async (c: QrRecord) => {
    try {
      await restoreCode(c.id)
      setTrashCodes((cs) => cs.filter((x) => x.id !== c.id))
      toast.success(`已恢复「${c.title || CONTENT_TYPE_LABELS[c.type]}」`)
      load(1)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '恢复失败')
    }
  }

  const onPin = async (c: QrRecord) => {
    try {
      await updateCode(c.id, { pinned: c.pinned ? 0 : 1 })
      setCodes((cs) => cs.map((x) => (x.id === c.id ? { ...x, pinned: c.pinned ? 0 : 1 } : x)))
      toast.success(c.pinned ? '已取消置顶' : '已置顶')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '操作失败')
    }
  }

  const onNote = async (c: QrRecord) => {
    const note = window.prompt('备注(仅自己可见,如「贴在 3 号仓库货架」)', c.note ?? '')
    if (note === null) return
    try {
      await updateCode(c.id, { note: note.trim() || null })
      setCodes((cs) => cs.map((x) => (x.id === c.id ? { ...x, note: note.trim() || null } : x)))
      toast.success(note.trim() ? '备注已保存' : '备注已清空')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '保存失败')
    }
  }

  const load = useCallback(
    async (p = 1, append = false) => {
      if (append) setLoadingMore(true)
      try {
        const res = await listCodes({
          q,
          type: typeFilter === 'all' ? undefined : typeFilter,
          sort,
          batch: batchFilter ?? undefined,
          folder: folderFilter ?? undefined,
          page: p,
          pageSize: PAGE_SIZE,
        })
        setTotal(res.total)
        setPage(p)
        setCodes((prev) => (append ? [...prev, ...res.codes] : res.codes))
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : '加载失败')
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [q, typeFilter, sort, batchFilter, folderFilter],
  )

  // 搜索/筛选变化防抖后重新加载第 1 页
  useEffect(() => {
    setLoading(true)
    const t = setTimeout(() => load(1), 300)
    return () => clearTimeout(t)
  }, [load])

  // 批次分组(基于已加载数据; 筛选由服务端精确执行)
  const batches = useMemo(() => {
    const map = new Map<string, QrRecord[]>()
    for (const c of codes) {
      if (!c.batchId) continue
      const arr = map.get(c.batchId) ?? []
      arr.push(c)
      map.set(c.batchId, arr)
    }
    return Array.from(map.entries())
      .map(([batchId, items]) => ({ batchId, count: items.length, createdAt: items[0]?.createdAt ?? 0 }))
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [codes])

  const folders = useMemo(() => {
    const set = new Set<string>()
    for (const c of codes) if (c.folder) set.add(c.folder)
    return Array.from(set)
  }, [codes])

  const hasMore = page * PAGE_SIZE < total

  const onCopy = async (c: QrRecord) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(c.shareCode))
      toast.success('分享链接已复制')
    } catch {
      toast.error('复制失败')
    }
  }

  const onDelete = async (c: QrRecord) => {
    if (!window.confirm(`删除「${c.title || CONTENT_TYPE_LABELS[c.type]}」?将移入回收站,30 天内可恢复。`)) return
    try {
      await deleteCode(c.id)
      setCodes((cs) => cs.filter((x) => x.id !== c.id))
      setTotal((t) => t - 1)
      toast.success('已删除')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '删除失败')
    }
  }

  const onEdit = (c: QrRecord) => {
    sessionStorage.setItem('qr-studio-edit', JSON.stringify(c))
    navigate('/')
  }

  const toggleSel = (id: string) => {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const exitSelect = () => {
    setSelectMode(false)
    setSelected(new Set())
  }

  const onBatchMove = async () => {
    if (!selected.size) return
    setBatchBusy(true)
    try {
      const { affected } = await batchOps([...selected], 'move', moveFolder.trim() || null)
      toast.success(`已移动 ${affected} 个码`)
      setMoveOpen(false)
      exitSelect()
      load(1)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '移动失败')
    } finally {
      setBatchBusy(false)
    }
  }

  const onBatchDelete = async () => {
    if (!selected.size) return
    if (!window.confirm(`删除选中的 ${selected.size} 个码?此操作不可撤销。`)) return
    setBatchBusy(true)
    try {
      const { affected } = await batchOps([...selected], 'delete')
      toast.success(`已删除 ${affected} 个码`)
      exitSelect()
      load(1)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '删除失败')
    } finally {
      setBatchBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">
            我的码
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {user?.name}{total > 0 ? ` · 共 ${total} 个` : ''}
            </span>
          </h1>
          <div className="flex items-center gap-2">
            <Button onClick={() => navigate('/')} className="bg-emerald-600 hover:bg-emerald-700">
              <QrIcon className="mr-1.5 h-4 w-4" /> 新建二维码
            </Button>
            <Button variant="outline" onClick={() => { setTrashOpen(true); loadTrash() }}>
              <Trash2 className="mr-1.5 h-4 w-4" /> 回收站
            </Button>
            <Button variant="outline" onClick={openLogs}>
              <HistoryIcon className="mr-1.5 h-4 w-4" /> 日志
            </Button>
            <Button variant="outline" onClick={() => setApiOpen(true)}>
              <KeyRound className="mr-1.5 h-4 w-4" /> API
            </Button>
          </div>
        </div>

        {loading ? (
          <p className="py-20 text-center text-muted-foreground">加载中…</p>
        ) : codes.length === 0 && !q && typeFilter === 'all' ? (
          <div className="rounded-xl border border-dashed py-20 text-center">
            <QrIcon className="mx-auto h-10 w-10 text-muted-foreground/40" />
            <p className="mt-3 text-muted-foreground">还没有创建任何码</p>
            <Button onClick={() => navigate('/')} className="mt-4 bg-emerald-600 hover:bg-emerald-700">
              去创建第一个
            </Button>
          </div>
        ) : (
          <>
          {/* 工具栏: 搜索 / 类型 / 排序 / 多选 */}
          <Card>
            <CardContent className="flex flex-wrap items-center gap-2 p-3">
              <div className="relative min-w-0 flex-1 sm:min-w-52">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="搜索标题 / 类型 / 码号"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {q && (
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setQ('')}
                    aria-label="清除搜索"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="类型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部类型</SelectItem>
                  {Object.entries(CONTENT_TYPE_LABELS).map(([t, label]) => (
                    <SelectItem key={t} value={t}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="排序" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">最新创建</SelectItem>
                  <SelectItem value="oldest">最早创建</SelectItem>
                  <SelectItem value="scans">扫码最多</SelectItem>
                  <SelectItem value="title">标题 A-Z</SelectItem>
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant={selectMode ? 'default' : 'outline'}
                className={selectMode ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              >
                <CheckSquare className="mr-1 h-3.5 w-3.5" /> {selectMode ? '退出多选' : '批量'}
              </Button>
            </CardContent>
          </Card>

          {/* 批量操作条 */}
          {selectMode && (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-2 p-3">
                <span className="text-sm">已选 {selected.size} 个</span>
                <Button size="sm" variant="outline" disabled={!selected.size} onClick={() => setMoveOpen(true)}>
                  <FolderInput className="mr-1 h-3.5 w-3.5" /> 移动到分区
                </Button>
                <Button size="sm" variant="outline" className="text-destructive" disabled={!selected.size} onClick={onBatchDelete}>
                  <Trash2 className="mr-1 h-3.5 w-3.5" /> 批量删除
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelected(new Set(codes.filter((c) => c.isOwner !== false).map((c) => c.id)))}
                >
                  全选本页
                </Button>
                <span className="text-xs text-muted-foreground">批量删除仅对你是属主的码生效</span>
              </CardContent>
            </Card>
          )}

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
                  全部
                </Button>
                {batches.map((b) => (
                  <Button
                    key={b.batchId}
                    size="sm"
                    variant={batchFilter === b.batchId ? 'default' : 'outline'}
                    className={batchFilter === b.batchId ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                    onClick={() => setBatchFilter(batchFilter === b.batchId ? null : b.batchId)}
                  >
                    {b.batchId.slice(0, 6)}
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

          {codes.length === 0 ? (
            <p className="py-16 text-center text-muted-foreground">没有符合条件的码,试试换个关键词或筛选条件</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {codes.map((c) => (
                <Card key={c.id} className={selected.has(c.id) ? 'ring-2 ring-emerald-500' : ''}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex gap-3">
                      {selectMode ? (
                        <button
                          className="flex h-[120px] w-[120px] shrink-0 items-center justify-center rounded-lg border-2 border-dashed"
                          onClick={() => toggleSel(c.id)}
                          aria-label="选择此码"
                        >
                          <CheckSquare className={`h-8 w-8 ${selected.has(c.id) ? 'text-emerald-600' : 'text-muted-foreground/40'}`} />
                        </button>
                      ) : (
                        <QRThumb value={getShareUrl(c.shareCode)} />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {!!c.pinned && <Pin className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />}
                          {c.title || CONTENT_TYPE_LABELS[c.type]}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {CONTENT_TYPE_LABELS[c.type]} · 扫码 {c.scanCount} 次
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {new Date(c.createdAt * 1000).toLocaleString()}
                        </p>
                        {c.note && (
                          <p className="mt-1 truncate rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700" title={c.note}>
                            📝 {c.note}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!selectMode && (
                        <>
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
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                className={`h-7 w-7 p-0 ${c.pinned ? 'text-emerald-600' : 'text-muted-foreground'}`}
                                aria-label={c.pinned ? '取消置顶' : '置顶'}
                                title={c.pinned ? '取消置顶' : '置顶'}
                                onClick={() => onPin(c)}
                              >
                                {c.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className={`h-7 w-7 p-0 ${c.note ? 'text-amber-600' : 'text-muted-foreground'}`}
                                aria-label="备注"
                                title="备注"
                                onClick={() => onNote(c)}
                              >
                                <StickyNote className="h-3.5 w-3.5" />
                              </Button>
                              <Button size="sm" variant="outline" className="text-destructive" onClick={() => onDelete(c)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          ) : (
                            <span className="self-center text-[10px] text-muted-foreground">共享码</span>
                          )}
                        </>
                      )}
                      {selectMode && (
                        <Button size="sm" variant={selected.has(c.id) ? 'default' : 'outline'} className={selected.has(c.id) ? 'bg-emerald-600 hover:bg-emerald-700' : ''} onClick={() => toggleSel(c.id)}>
                          <CheckSquare className="mr-1 h-3.5 w-3.5" /> {selected.has(c.id) ? '已选中' : '选择'}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          {hasMore && (
            <div className="text-center">
              <Button variant="outline" disabled={loadingMore} onClick={() => load(page + 1, true)}>
                {loadingMore ? '加载中…' : `加载更多(还有 ${total - page * PAGE_SIZE} 个)`}
              </Button>
            </div>
          )}
          </>
        )}
      </main>
      <CodeStatsDialog codeId={statsId || ''} open={!!statsId} onOpenChange={(v) => !v && setStatsId(null)} />
      <RecordsDialog codeId={recordsId || ''} fields={recordsFields} open={!!recordsId} onOpenChange={(v) => !v && setRecordsId(null)} />
      <CollabDialog codeId={collabId || ''} open={!!collabId} onOpenChange={(v) => !v && setCollabId(null)} />
      <ApiKeyDialog open={apiOpen} onOpenChange={setApiOpen} />
      {/* 回收站: 软删除 30 天可恢复 */}
      <Dialog open={trashOpen} onOpenChange={setTrashOpen}>
        <DialogContent className="max-h-[80vh] max-w-lg overflow-auto">
          <DialogHeader>
            <DialogTitle>回收站({trashCodes.length})</DialogTitle>
          </DialogHeader>
          {trashCodes.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">回收站是空的(删除的码保留 30 天)</p>
          ) : (
            <div className="space-y-2">
              {trashCodes.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.title || CONTENT_TYPE_LABELS[c.type]}</p>
                    <p className="text-xs text-muted-foreground">
                      {CONTENT_TYPE_LABELS[c.type]} · 删除于 {new Date(c.createdAt * 1000).toLocaleDateString()}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onRestore(c)}>
                    <RotateCcw className="mr-1 h-3.5 w-3.5" /> 恢复
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* 操作日志 */}
      <Dialog open={logsOpen} onOpenChange={setLogsOpen}>
        <DialogContent className="max-h-[80vh] max-w-lg overflow-auto">
          <DialogHeader>
            <DialogTitle>操作日志(最近 100 条)</DialogTitle>
          </DialogHeader>
          {logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">暂无操作记录</p>
          ) : (
            <div className="space-y-1 text-xs">
              {logs.map((l, i) => (
                <div key={i} className="flex items-center gap-2 rounded px-2 py-1 odd:bg-muted/40">
                  <span className="w-32 shrink-0 text-muted-foreground">
                    {new Date(l.createdAt * 1000).toLocaleString('zh-CN', { hour12: false })}
                  </span>
                  <span className={`w-14 shrink-0 font-medium ${l.action === 'delete' ? 'text-destructive' : l.action === 'create' ? 'text-emerald-600' : ''}`}>
                    {l.action === 'create' ? '创建' : l.action === 'update' ? '编辑' : l.action === 'delete' ? '删除' : l.action === 'restore' ? '恢复' : '导出'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {l.detail || l.target || ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* 批量移动分区弹窗 */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>移动 {selected.size} 个码到分区</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="分区名(留空则移出分区)"
              value={moveFolder}
              onChange={(e) => setMoveFolder(e.target.value)}
              list="folder-options"
            />
            <datalist id="folder-options">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <Button className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={batchBusy} onClick={onBatchMove}>
              {batchBusy ? '移动中…' : '确认移动'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
