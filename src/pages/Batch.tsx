import { useEffect, useMemo, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import { FileArchive, FileText, Printer, Upload, Save, LayoutDashboard, LogIn, Palette } from 'lucide-react'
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
import {
  bulkCreateCodes, listBatches, getBatchCodes, updateBatchCodes,
  type BulkCreatedCode, type BatchInfo, type BatchChildCode,
} from '@/api/codes'
import { getShareUrl } from '@/lib/share'
import { ApiError } from '@/lib/http'
import { buildQrOptions } from '@/lib/qr-image'
import { STYLE_PRESETS } from '@/lib/style-presets'
import { DEFAULT_STYLE, type StyleState } from '@/types/qr'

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

function PreviewQR({ value, style }: { value: string; style: StyleState }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    buildQrOptions({ ...style, size: 96 }, value).then((opt) => {
      if (!live || !ref.current) return
      const qr = new QRCodeStyling(opt)
      el.innerHTML = ''
      qr.append(el)
    })
    return () => { live = false }
  }, [value, style])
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
  // Excel 列映射
  const [sheetCols, setSheetCols] = useState<{ headers: string[]; rows: string[][] } | null>(null)
  const [contentCol, setContentCol] = useState(0)
  const [titleCol, setTitleCol] = useState(-1)
  // 批次管理(子码在线表格)
  const [batches, setBatches] = useState<BatchInfo[]>([])
  const [curBatch, setCurBatch] = useState<string | null>(null)
  const [children, setChildren] = useState<BatchChildCode[] | null>(null)
  const [batchBusy, setBatchBusy] = useState(false)

  useEffect(() => {
    if (!user) return
    listBatches()
      .then(({ batches }) => setBatches(batches))
      .catch(() => {})
  }, [user])

  const openBatch = async (batchId: string) => {
    setBatchBusy(true)
    try {
      const { codes } = await getBatchCodes(batchId)
      setChildren(codes)
      setCurBatch(batchId)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '加载批次失败')
    } finally {
      setBatchBusy(false)
    }
  }

  const saveBatch = async () => {
    if (!children || !curBatch) return
    setBatchBusy(true)
    try {
      const updates = children.map((c) => ({ id: c.id, title: c.title ?? '', content: c.content }))
      const { affected } = await updateBatchCodes(curBatch, updates)
      toast.success(`已保存 ${affected} 个子码(二维码图案不变)`)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '保存失败')
    } finally {
      setBatchBusy(false)
    }
  }
  const logoInputRef = useRef<HTMLInputElement | null>(null)
  // 批量码样式: 预设 + 自定义颜色/logo, 离线导出与活码导出统一生效
  const [style, setStyle] = useState<StyleState>({ ...DEFAULT_STYLE, ...STYLE_PRESETS[0].style } as StyleState)
  const [presetId, setPresetId] = useState(STYLE_PRESETS[0].id)

  const applyPreset = (id: string) => {
    const p = STYLE_PRESETS.find((x) => x.id === id)
    setPresetId(id)
    if (p) setStyle((s) => ({ ...s, ...p.style }) as StyleState)
  }

  // 按当前样式建码(size 由调用处指定)
  const makeStyledQr = async (data: string, size = 300) =>
    new QRCodeStyling(await buildQrOptions({ ...style, size }, data))

  const handleLogo = (file: File | undefined) => {
    if (!file) return
    if (file.size > 500 * 1024) { toast.error('Logo 图片请小于 500KB'); return }
    const r = new FileReader()
    r.onload = () => {
      setStyle((s) => ({ ...s, logo: r.result as string, ecLevel: 'H' }) as StyleState)
      setPresetId('custom')
      toast.success('Logo 已应用')
    }
    r.readAsDataURL(file)
  }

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

  // Excel 导入: 先解析出列, 用户映射内容列/标题列后导入
  const handleSheet = (file: File | undefined) => {
    if (!file) return
    const r = new FileReader()
    r.onload = () => {
      try {
        const wb = XLSX.read(r.result, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const aoa = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '' })
        const rows = aoa.filter((row) => row.some((c) => String(c ?? '').trim()))
        if (!rows.length) {
          toast.error('表格无有效数据')
          return
        }
        const first = rows[0].map((c) => String(c ?? '').trim())
        // 首行全是非空短文本、无重复、非纯数字 → 认为是表头
        const isHeader =
          rows.length > 1 &&
          first.length > 0 &&
          first.every((c) => c.length > 0 && c.length <= 20) &&
          new Set(first).size === first.length &&
          first.every((c) => !/^\d+(\.\d+)?$/.test(c))
        setSheetCols({
          headers: isHeader ? first : first.map((_, i) => `第 ${i + 1} 列`),
          rows: (isHeader ? rows.slice(1) : rows).map((row) => row.map((c) => String(c ?? '').trim())),
        })
        setContentCol(0)
        setTitleCol(isHeader && first.length > 1 ? 1 : -1)
      } catch {
        toast.error('表格解析失败')
      }
    }
    r.readAsArrayBuffer(file)
  }

  const applySheet = () => {
    if (!sheetCols) return
    const lines = sheetCols.rows
      .map((row) => {
        const content = row[contentCol] ?? ''
        if (!content) return null
        const title = titleCol >= 0 ? row[titleCol] ?? '' : ''
        return title ? `${content}\t${title}` : content
      })
      .filter(Boolean) as string[]
    if (!lines.length) {
      toast.error('所选内容列无有效数据')
      return
    }
    setText((t) => (t ? t + '\n' + lines.join('\n') : lines.join('\n')))
    setSheetCols(null)
    setGenerated(null)
    toast.success(`已导入 ${lines.length} 条`)
  }

  const handleImportFile = (file: File | undefined) => {
    if (!file) return
    if (/\.(xlsx|xls)$/i.test(file.name)) handleSheet(file)
    else handleCsv(file)
  }

  // 离线导出 ZIP(每码一张 PNG, 二维码内容=原始 payload)
  const downloadZip = async () => {
    if (!assertHas()) return
    setBusy(true)
    try {
      const zip = new JSZip()
      for (let i = 0; i < payloads.length; i++) {
        const blob = (await (await makeStyledQr(payloads[i])).getRawData('png')) as Blob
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
        const blob = (await (await makeStyledQr(payloads[i])).getRawData('png')) as Blob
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

  // 标签排版规格(不干胶常用尺寸, A4 智能排版)
  const [labelSpec, setLabelSpec] = useState<'g60' | 'm45' | 's38'>('g60')
  const LABEL_SPECS = {
    g60: { name: '大标签 60×65mm', w: 60, h: 65 },
    m45: { name: '中标签 45×30mm', w: 45, h: 30 },
    s38: { name: '小标签 38×13mm', w: 38, h: 13 },
  }

  // 标签打印: 按规格 A4 排版, 支持(离线 payload 或活码 shareCode)两种来源
  const printLabels = async (list: { value: string; label: string }[]) => {
    if (!list.length) return
    setBusy(true)
    try {
      const spec = LABEL_SPECS[labelSpec]
      const qrMm = Math.min(spec.w - 6, spec.h - 6)
      const showLabel = spec.h - qrMm >= 6
      const cells: string[] = []
      for (const item of list) {
        const blob = (await (await makeStyledQr(item.value)).getRawData('png')) as Blob
        const src = await blobToDataURL(blob)
        cells.push(
          `<td style="width:${spec.w}mm;height:${spec.h}mm;text-align:center;vertical-align:middle;border:1px dashed #ddd;">
            <img src="${src}" style="width:${qrMm}mm;height:${qrMm}mm;"/>
            ${showLabel ? `<div style="font-size:${labelSpec === 's38' ? 6 : 8}px;color:#333;margin-top:1mm;overflow:hidden;white-space:nowrap;">${escapeHtml(item.label)}</div>` : ''}
          </td>`,
        )
      }
      const w = window.open('', '_blank')
      if (!w) {
        toast.error('请允许弹窗后重试')
        return
      }
      w.document.write(
        `<html><head><title>二维码标签打印</title><style>@page{size:A4;margin:8mm}body{font-family:sans-serif;margin:0}table{border-collapse:collapse;table-layout:fixed}</style></head><body><table><tr>${cells.join('</tr><tr>')}</tr></table><script>window.onload=function(){window.print()}<\/script></body></html>`,
      )
      w.document.close()
      toast.success(`已按「${spec.name}」打开打印窗口`)
    } catch {
      toast.error('生成失败')
    } finally {
      setBusy(false)
    }
  }

  const printHtml = () => {
    if (!assertHas()) return
    printLabels(payloads.map((p, i) => ({ value: p, label: safeName(items[i], i) })))
  }
  const printLiveLabels = () =>
    printLabels(generated?.map((c) => ({ value: getShareUrl(c.shareCode), label: c.title || `#${c.serialNo}` })) ?? [])

  // 生成可追踪活码(落库, 二维码内容=分享落地页 URL)
  const generateLive = async () => {
    if (!assertHas()) return
    if (!user) { toast.error('生成活码需要登录'); return }
    setBusy(true)
    try {
      const res = await bulkCreateCodes({
        type,
        items: items.map((s) => ({ content: s })),
        style,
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
        const blob = (await (await makeStyledQr(url)).getRawData('png')) as Blob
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
          <div className="min-w-0 space-y-6">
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
                  <Label>表格导入(CSV 第一列内容/第二列标题;Excel 可选列)</Label>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    onChange={(e) => { handleImportFile(e.target.files?.[0]); e.target.value = '' }}
                  />
                  <Button variant="outline" size="sm" onClick={() => csvInputRef.current?.click()}>
                    <Upload className="mr-1.5 h-4 w-4" /> 选择文件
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
              {/* Excel 列映射面板 */}
              {sheetCols && (
                <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-medium">Excel 列映射(识别到 {sheetCols.rows.length} 行数据)</p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">内容列(必选)</Label>
                      <Select value={String(contentCol)} onValueChange={(v) => setContentCol(Number(v))}>
                        <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {sheetCols.headers.map((h, i) => (
                            <SelectItem key={i} value={String(i)}>{h}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">标题列(可选)</Label>
                      <Select value={String(titleCol)} onValueChange={(v) => setTitleCol(Number(v))}>
                        <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="-1">不导入标题</SelectItem>
                          {sheetCols.headers.map((h, i) => (
                            <SelectItem key={i} value={String(i)}>{h}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="rounded border bg-background p-2 text-xs text-muted-foreground">
                    内容预览:{sheetCols.rows.slice(0, 3).map((row) => row[contentCol] || '(空)').join(' | ')}
                    {titleCol >= 0 && (
                      <>
                        <br />
                        标题预览:{sheetCols.rows.slice(0, 3).map((row) => row[titleCol] || '(空)').join(' | ')}
                      </>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={applySheet}>
                      导入 {sheetCols.rows.length} 行
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSheetCols(null)}>取消</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 批量码样式: 预设 + 自定义,离线导出与活码统一生效 */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Palette className="h-4 w-4 text-emerald-600" /> 码样式
                <span className="ml-auto text-xs font-normal text-muted-foreground">对全部导出与活码生效</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label>预设样式</Label>
                  <Select value={presetId} onValueChange={applyPreset}>
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STYLE_PRESETS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">码色</Label>
                    <input
                      type="color"
                      className="h-9 w-12 cursor-pointer rounded border bg-background p-1"
                      value={style.fgColor}
                      onChange={(e) => { setStyle((s) => ({ ...s, fgColor: e.target.value }) as StyleState); setPresetId('custom') }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">背景</Label>
                    <input
                      type="color"
                      className="h-9 w-12 cursor-pointer rounded border bg-background p-1"
                      value={style.bgColor}
                      onChange={(e) => { setStyle((s) => ({ ...s, bgColor: e.target.value }) as StyleState); setPresetId('custom') }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Logo(居中)</Label>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => { handleLogo(e.target.files?.[0]); e.target.value = '' }}
                  />
                  <Button variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                    上传 Logo
                  </Button>
                  {style.logo && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setStyle((s) => ({ ...s, logo: null }) as StyleState)}>
                      移除
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          </div>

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
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">标签规格(打印用)</Label>
                  <Select value={labelSpec} onValueChange={(v) => setLabelSpec(v as 'g60' | 'm45' | 's38')}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(LABEL_SPECS).map(([k, s]) => (
                        <SelectItem key={k} value={k}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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
                        <Button variant="outline" size="sm" className="w-full" onClick={printLiveLabels} disabled={busy}>
                          <Printer className="mr-1 h-4 w-4" /> 标签打印({LABEL_SPECS[labelSpec].name})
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
                    <PreviewQR value={getShareUrl(c.shareCode)} style={style} />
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
                    <PreviewQR value={p} style={style} />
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

        {/* 管理已有批次: 子码在线表格(一物一码内容可改,图案不变) */}
        {user && batches.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">管理已有批次(子码内容在线改)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {batches.slice(0, 12).map((b) => (
                  <Button
                    key={b.batchId}
                    size="sm"
                    variant={curBatch === b.batchId ? 'default' : 'outline'}
                    className={curBatch === b.batchId ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                    disabled={batchBusy}
                    onClick={() => (curBatch === b.batchId ? setCurBatch(null) : openBatch(b.batchId))}
                  >
                    {b.name?.slice(0, 8) || b.batchId.slice(0, 6)}({b.count})
                  </Button>
                ))}
              </div>
              {curBatch && children && (
                <>
                  <div className="max-h-[50vh] overflow-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-muted/80 text-xs">
                        <tr>
                          <th className="w-14 px-2 py-1.5 text-left">序号</th>
                          <th className="w-40 px-2 py-1.5 text-left">标题</th>
                          <th className="px-2 py-1.5 text-left">内容(网址自动补 https://)</th>
                          <th className="w-28 px-2 py-1.5 text-left">码号</th>
                        </tr>
                      </thead>
                      <tbody>
                        {children.slice(0, 200).map((c, i) => (
                          <tr key={c.id} className="border-t">
                            <td className="px-2 py-1 font-mono text-xs text-muted-foreground">#{c.serialNo ?? i + 1}</td>
                            <td className="px-2 py-1">
                              <Input
                                className="h-7 text-xs"
                                value={c.title ?? ''}
                                onChange={(e) =>
                                  setChildren((cs) =>
                                    cs ? cs.map((x) => (x.id === c.id ? { ...x, title: e.target.value } : x)) : cs,
                                  )
                                }
                              />
                            </td>
                            <td className="px-2 py-1">
                              <Input
                                className="h-7 font-mono text-xs"
                                value={c.content}
                                onChange={(e) =>
                                  setChildren((cs) =>
                                    cs ? cs.map((x) => (x.id === c.id ? { ...x, content: e.target.value } : x)) : cs,
                                  )
                                }
                              />
                            </td>
                            <td className="px-2 py-1 font-mono text-[10px] text-muted-foreground">{c.shareCode}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {children.length > 200 && (
                    <p className="text-xs text-muted-foreground">仅显示前 200 个,共 {children.length} 个子码</p>
                  )}
                  <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={batchBusy} onClick={saveBatch}>
                    <Save className="mr-1.5 h-4 w-4" /> {batchBusy ? '保存中…' : '保存修改(二维码图案不变)'}
                  </Button>
                </>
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

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}
