import { useEffect, useMemo, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import JSZip from 'jszip'
import { jsPDF } from 'jspdf'
import { FileArchive, FileText, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'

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

/** 预览缩略图 */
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
  const [text, setText] = useState('')
  const [type, setType] = useState<'text' | 'url'>('text')
  const [busy, setBusy] = useState(false)

  const items = useMemo(() => text.split('\n').map((s) => s.trim()).filter(Boolean), [text])
  const payloads = useMemo(
    () => items.map((s) => (type === 'url' && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? `https://${s}` : s)),
    [items, type],
  )

  const assertHas = () => {
    if (!payloads.length) {
      toast.error('请先在左侧输入内容(每行一条)')
      return false
    }
    return true
  }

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
          if (row >= rows) {
            row = 0
            pdf.addPage()
          }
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
      if (!w) {
        toast.error('请允许弹窗后重试')
        return
      }
      const cells = imgs
        .map(
          (im) =>
            `<td style="text-align:center;padding:10px;border:1px solid #ccc;width:33%;vertical-align:top;"><img src="${im.src}" style="width:160px;height:160px;"/><div style="font-size:11px;color:#555;margin-top:4px;word-break:break-all;">${im.label}</div></td>`,
        )
        .join('')
      w.document.write(
        `<html><head><title>二维码标签打印</title><style>@page{size:A4;margin:10mm}body{font-family:sans-serif}table{border-collapse:collapse;width:100%}</style></head><body><table>${cells}</table><script>window.onload=function(){window.print()}<\/script></body></html>`,
      )
      w.document.close()
      toast.success('已打开打印窗口')
    } catch {
      toast.error('生成失败')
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
            每行一条内容,批量生成二维码并下载 ZIP / A4 排版 PDF / 直接打印,适合标签制作。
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
              <Textarea
                rows={12}
                placeholder={'每行一条,例如:\nhttps://example.com/p1\nhttps://example.com/p2\n联系电话:13800000000'}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="font-mono text-sm"
              />
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">下载 / 打印</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {busy && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner className="h-4 w-4" /> 生成中…
                </div>
              )}
              <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={downloadZip} disabled={busy}>
                <FileArchive className="mr-1.5 h-4 w-4" /> ZIP 打包(每码一张 PNG)
              </Button>
              <Button variant="outline" className="w-full" onClick={downloadPdf} disabled={busy}>
                <FileText className="mr-1.5 h-4 w-4" /> A4 排版 PDF
              </Button>
              <Button variant="outline" className="w-full" onClick={printHtml} disabled={busy}>
                <Printer className="mr-1.5 h-4 w-4" /> 打印(Ctrl+P)
              </Button>
              <p className="text-xs text-muted-foreground">默认纯前端生成,不保存到云端。批量数据不上传。</p>
            </CardContent>
          </Card>
        </div>

        {payloads.length > 0 && (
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
