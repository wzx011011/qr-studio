import { useEffect, useMemo, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import Papa from 'papaparse'
import { FileArchive, FileText, Printer, Upload, Save, LayoutDashboard, LogIn } from 'lucide-react'
import { toast } from 'sonner'
import { Link } from 'react-router'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'
import { useAuth } from '@/context/AuthContext'
import { bulkCreateCodes, type BulkCreatedCode } from '@/api/codes'
import { getShareUrl } from '@/lib/share'
import { ApiError } from '@/lib/http'

function makeQR(data: string, size = 300) {
  return new QRCodeStyling({
    width: size, height: size, data: data || ' ', margin: 2,
    dotsOptions: { color: '#1a1a2e' }, backgroundOptions: { color: '#fff' },
  })
}

function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = rej
    r.readAsDataURL(blob)
  })
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function safeName(s: string, i: number) {
  const t = s.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 20)
  return t || `qr-${i + 1}`
}

function PreviewQR({ value }: { value: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const qr = makeQR(value, 96)
    el.innerHTML = ''
    qr.append(el)
  }, [value])
  return <div ref={ref} className="h-[80px] w-[80px]" />
}

export default function Batch() {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [type, setType] = useState<'text' | 'url'>('text')
  const [batchName, setBatchName] = useState('')
  const [busy, setBusy] = useState(false)
  const [generated, setGenerated] = useState<BulkCreatedCode[] | null>(null)
  const csvInputRef = useRef<HTMLInputElement | null>(null)

  const items = useMemo(() => text.split('\n').map((s) => s.trim()).filter(Boolean), [text])
  const payloads = useMemo(
    () => items.map((s) => (type === 'url' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? `https://${s}` : s)),
    [items, type],
  )

  const assertHas = () => {
    if (!payloads.length) {
      toast.error('请先输入内容(每行一条)或导入 CSV')
      return false
    }
    return true
  }

  // CSV 导入: 第一列=内容, 第二列(可选)=标题
  const handleCsv = (file: File | undefined) => {
    if (!file) return
    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete: (res) => {
        const lines: string[] = []
        for (const row of res.data) {
          const content = (row[0] ?? '').trim()
          const title = (row[1] ?? '').trim()
          if (!content) continue
          lines.push(title ? `${content}\t${title}` : content)
        }
        if (!lines.length) {
          toast.error('CSV 无有效数据(第一列应为内容)')
          return
        }
        setText((t) => (t ? t + '\n' + lines.join('\n') : lines.join('\n')))
        toast.success(`已导入 ${lines.length} 条`)
      },
      error: () => toast.error('CSV 解析失败'),
    })
  }

  // 离线导出 ZIP(每码一张 PNG, 二维码内容=原始 payload)
  const downloadZip = async () => {
    if (!assertHas()) return
    setBusy(true)
    try {
      const zip = new JSZip()
      for (let i = 0; i < payloads.length; i++) {
        const blob = (await makeQR(payloads[i]).getRawData('png')) as Blob
        zip.file(`${String(i + 1).padStart(3, '0')}-${safeName(items[i], i)}.png`, blob)
      }
      const content = await zip.generateAsync({ type: 'blob' })
      downloadBlob(content, `qrcodes-${payloads.length}.zip`)
      toast.success(`已打包 ${payloads.length} 个二维码 (ZIP)`)
    } catch {
      toast.error('打包失败')
    } finally {
      setBusy(false)
    }
  }

  const downloadPdf = async () => {
    if (!assertHas()) return
    setBusy(true)
    try {
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
      const pageW = 210, pageH = 297, margin = 12
      const cols = 3, rows = 5
      const cellW = (pageW - 2 * margin) / cols
      const cellH = (pageH - 2 * margin) / rows
      const qrSize = Math.min(cellW, cellH) - 14
      let col = 0, row = 0
      for (let i = 0; i < payloads.length; i++) {
        const blob = (await makeQR(payloads[i]).getRawData('png')) as Blob
        const dataUrl = await blobToDataURL(blob)
        const x = margin + col * cellW + (cellW - qrSize) / 2
        const y = margin + row * cellH + 4
        pdf.addImage(dataUrl, 'PNG', x, y, qrSize, qrSize)
        pdf.setFontSize(7)
        pdf.text(safeName(items[i], i).slice(0, 24), margin + col * cellW + cellW / 2, y + qrSize + 5, { align: 'center' })
        col++
        if (col >= cols) {
          col = 0
          row++
          if (row >= rows) { row = 0; pdf.addPage() }
        }
      }
      pdf.save(`qrcodes-${payloads.length}.pdf`)
      toast.success(`已生成 PDF(${payloads.length} 个,A4 排版)`)
    } catch {
      toast.error('PDF 生成失败')
    } finally {
      setBusy(false)
    }
  }

  const printHtml = async () => {
    if (!assertHas()) return
    setBusy(true)
    try {
      const imgs: { src: string; label: string }[] = []
      for (let i = 0; i < payloads.length; i++) {
        const blob = (await makeQR(payloads[i]).getRawData('png')) as Blob
        imgs.push({ src: await blobToDataURL(blob), label: safeName(items[i], i) })
      }
      const w = window.open('', '_blank')
      if (!w) { toast.error('请允许弹窗后重试'); return }
      const cells = imgs
        .map((im) => `<td style="text-align:center;padding:10px;border:1px solid #ccc;width:33%;vertical-align:top;"><img src="${im.src}" style="width:160px;height:160px;"/><div style="font-size:11px;color:#555;margin-top:4px;word-break:break-all;">${im.label}</div></td>`)
        .join('')
      w.document.write(`<html><head><title>二维码标签打印</title><style>@page{size:A4;margin:10mm}body{font-family:sans-serif}table{border-collapse:collapse;width:100%}</style></head><body><table>${cells}</table><script>window.onload=function(){window.print()}<\/script></body></html>`)
      w.document.close()
      toast.success('已打开打印窗口')
    } catch {
      toast.error('生成失败')
    } finally {
      setBusy(false)
    }
  }

  // 生成可追踪活码(落库, 二维码内容=分享落地页 URL)
  const generateLive = async () => {
    if (!assertHas()) return
    if (!user) { toast.error('生成活码需要登录'); return }
    setBusy(true)
    try {
      const res = await bulkCreateCodes({
        type,
        items: items.map((s) => ({ content: s })),
        batchName: batchName.trim() || undefined,
      })
      setGenerated(res.codes)
      toast.success(`已生成 ${res.count} 个可追踪活码`)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '生成失败')
    } finally {
      setBusy(false)
    }
  }

  // 导出活码 ZIP: 每码 PNG(二维码=落地页URL) + 清单 CSV(序号/标题/链接)
  const downloadLiveZip = async () => {
    if (!generated) return
    setBusy(true)
    try {
      const zip = new JSZip()
      for (const c of generated) {
        const url = getShareUrl(c.shareCode)
        const blob = (await makeQR(url).getRawData('png')) as Blob
        zip.file(`${String(c.serialNo).padStart(3, '0')}-${safeName(c.title || c.shareCode, c.serialNo - 1)}.png`, blob)
      }
      const header = '序号,标题,扫码链接'
      const rows = generated.map((c) => `${c.serialNo},${escapeCsv(c.title || '')},${getShareUrl(c.shareCode)}`)
      zip.file('清单.csv', '\ufeff' + [header, ...rows].join('\n'))
      const content = await zip.generateAsync({ type: 'blob' })
      downloadBlob(content, `live-qrcodes-${generated.length}.zip`)
      toast.success(`已打包 ${generated.length} 个活码 + 清单`)
    } catch {
      toast.error('打包失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-bold">批量生成</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            每行一条或导入 CSV,可<span className="text-emerald-600 font-medium">离线导出</span>(ZIP/PDF/打印),也可<span className="text-emerald-600 font-medium">生成可追踪活码</span>(扫码统计、内容可改)。
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center justify-between text-base">
                <span>输入内容</span>
                <span className="text-xs font-normal text-muted-foreground">{payloads.length} 条</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label>内容类型</Label>
                  <Select value={type} onValueChange={(v) => setType(v as 'text' | 'url')}>
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">文本(原样)</SelectItem>
                      <SelectItem value="url">网址(自动补 https://)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>CSV 导入(第一列内容,第二列可选标题)</Label>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => { handleCsv(e.target.files?.[0]); e.target.value = '' }}
                  />
                  <Button variant="outline" size="sm" onClick={() => csvInputRef.current?.click()}>
                    <Upload className="mr-1.5 h-4 w-4" /> 选择 CSV
                  </Button>
                </div>
              </div>
              <Textarea
                rows={10}
                placeholder={'每行一条,例如:\nhttps://example.com/p1\nhttps://example.com/p2\n联系电话:13800000000'}
                value={text}
                onChange={(e) => { setText(e.target.value); setGenerated(null) }}
                className="font-mono text-sm"
              />
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">导出 / 生成</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {busy && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner className="h-4 w-4" /> 处理中…
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">离线导出(不入库,不追踪)</Label>
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={downloadZip} disabled={busy}>
                  <FileArchive className="mr-1.5 h-4 w-4" /> ZIP 打包
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" size="sm" onClick={downloadPdf} disabled={busy}>
                    <FileText className="mr-1 h-4 w-4" /> PDF
                  </Button>
                  <Button variant="outline" size="sm" onClick={printHtml} disabled={busy}>
                    <Printer className="mr-1 h-4 w-4" /> 打印
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5 border-t pt-3">
                <Label className="text-xs text-muted-foreground">可追踪活码(入库,扫码统计/可改)</Label>
                {user ? (
                  <>
                    <Input
                      placeholder="批次名(可选)"
                      value={batchName}
                      onChange={(e) => setBatchName(e.target.value)}
                      className="h-8 text-sm"
                    />
                    <Button className="w-full" variant="secondary" onClick={generateLive} disabled={busy || !payloads.length}>
                      <Save className="mr-1.5 h-4 w-4" /> 生成活码({payloads.length} 个)
                    </Button>
                    {generated && (
                      <>
                        <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={downloadLiveZip} disabled={busy}>
                          <FileArchive className="mr-1.5 h-4 w-4" /> 下载活码 ZIP+清单
                        </Button>
                        <Button asChild variant="outline" className="w-full" size="sm">
                          <Link to="/dashboard"><LayoutDashboard className="mr-1.5 h-4 w-4" /> 去 Dashboard 管理</Link>
                        </Button>
                      </>
                    )}
                  </>
                ) : (
                  <Button asChild variant="outline" className="w-full">
                    <Link to="/login"><LogIn className="mr-1.5 h-4 w-4" /> 登录后生成活码</Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {generated && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">已生成活码({generated.length} 个,扫码可追踪)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-12">
                {generated.slice(0, 12).map((c) => (
                  <div key={c.id} className="flex flex-col items-center gap-1">
                    <PreviewQR value={getShareUrl(c.shareCode)} />
                    <span className="w-full truncate text-center text-[10px] text-muted-foreground">#{c.serialNo}</span>
                  </div>
                ))}
              </div>
              {generated.length > 12 && (
                <p className="mt-2 text-xs text-muted-foreground">还有 {generated.length - 12} 个,下载 ZIP 可见全部。</p>
              )}
            </CardContent>
          </Card>
        )}

        {!generated && payloads.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">预览(前 12 条)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-12">
                {payloads.slice(0, 12).map((p, i) => (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <PreviewQR value={p} />
                    <span className="w-full truncate text-center text-[10px] text-muted-foreground">{safeName(items[i], i)}</span>
                  </div>
                ))}
              </div>
              {payloads.length > 12 && (
                <p className="mt-2 text-xs text-muted-foreground">还有 {payloads.length - 12} 条,下载可见全部。</p>
              )}
            </CardContent>
          </Card>
        )}
      </main>
      <Footer />
    </div>
  )
}

function escapeCsv(v: string) {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
