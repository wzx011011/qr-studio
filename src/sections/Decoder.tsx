import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { UploadCloud, ClipboardPaste, Copy, ExternalLink, ScanLine, X } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface DecodeResult {
  data: string
  imageUrl: string
}

function decodeImageFile(file: File): Promise<DecodeResult> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('请选择图片文件'))
      return
    }
    const imageUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('浏览器不支持 Canvas'))
        return
      }
      ctx.drawImage(img, 0, 0)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      })
      if (code && code.data) {
        resolve({ data: code.data, imageUrl })
      } else {
        URL.revokeObjectURL(imageUrl)
        reject(new Error('未在图片中识别到二维码，请换一张更清晰的图片'))
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(imageUrl)
      reject(new Error('图片加载失败'))
    }
    img.src = imageUrl
  })
}

export default function Decoder() {
  const [result, setResult] = useState<DecodeResult | null>(null)
  const [dragging, setDragging] = useState(false)
  const [decoding, setDecoding] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFile = useCallback(async (file: File | undefined) => {
    if (!file) return
    setDecoding(true)
    try {
      const r = await decodeImageFile(file)
      setResult((old) => {
        if (old) URL.revokeObjectURL(old.imageUrl)
        return r
      })
      toast.success('识别成功')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '识别失败')
    } finally {
      setDecoding(false)
    }
  }, [])

  // 支持直接粘贴截图
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (file) handleFile(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [handleFile])

  const isUrl = result ? /^https?:\/\//i.test(result.data) : false

  const copyResult = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.data)
      toast.success('内容已复制')
    } catch {
      toast.error('复制失败，请手动选择文本复制')
    }
  }

  const reset = () => {
    if (result) URL.revokeObjectURL(result.imageUrl)
    setResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScanLine className="h-5 w-5 text-emerald-600" /> 上传图片识别二维码
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              handleFile(e.dataTransfer.files?.[0])
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition ${
              dragging ? 'border-emerald-500 bg-emerald-50' : 'border-muted-foreground/25 hover:border-emerald-400 hover:bg-emerald-50/50'
            }`}
          >
            <UploadCloud className={`h-10 w-10 ${dragging ? 'text-emerald-600' : 'text-muted-foreground'}`} />
            <div>
              <p className="font-medium">{decoding ? '识别中…' : '点击选择或拖拽图片到这里'}</p>
              <p className="mt-1 flex items-center justify-center gap-1 text-xs text-muted-foreground">
                <ClipboardPaste className="h-3.5 w-3.5" /> 也可以直接 Ctrl+V 粘贴截图
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-base">识别结果</CardTitle>
            <Button variant="ghost" size="sm" onClick={reset}>
              <X className="mr-1 h-4 w-4" /> 清除
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start gap-4">
              <img
                src={result.imageUrl}
                alt="已上传的二维码"
                className="h-24 w-24 shrink-0 rounded-lg border object-contain"
              />
              <Textarea readOnly rows={4} value={result.data} className="font-mono text-sm" />
            </div>
            <div className="flex gap-2">
              <Button onClick={copyResult} className="bg-emerald-600 hover:bg-emerald-700">
                <Copy className="mr-1.5 h-4 w-4" /> 复制内容
              </Button>
              {isUrl && (
                <Button variant="outline" asChild>
                  <a href={result.data} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="mr-1.5 h-4 w-4" /> 打开链接
                  </a>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
