import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import {
  Type, Link2, Wifi, ContactRound, Phone, MessageSquare, Mail,
  Download, Copy, ImagePlus, Trash2, History, RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { buildPayload } from '@/lib/qr-payload'
import {
  CONTENT_TYPE_LABELS, DEFAULT_CONTENT, DEFAULT_STYLE,
  type ContentState, type ContentType, type HistoryItem, type StyleState,
} from '@/types/qr'

const HISTORY_KEY = 'qr-studio-history'
const MAX_HISTORY = 12

const TYPE_ICONS: Record<ContentType, typeof Type> = {
  text: Type, url: Link2, wifi: Wifi, vcard: ContactRound,
  phone: Phone, sms: MessageSquare, email: Mail,
}

const DOT_TYPES = [
  { value: 'square', label: '方块' },
  { value: 'dots', label: '圆点' },
  { value: 'rounded', label: '圆角' },
  { value: 'extra-rounded', label: '大圆角' },
  { value: 'classy', label: '花瓣' },
  { value: 'classy-rounded', label: '圆花瓣' },
] as const

const CORNER_SQUARE_TYPES = [
  { value: 'square', label: '方块' },
  { value: 'extra-rounded', label: '圆角' },
  { value: 'dot', label: '圆形' },
] as const

const CORNER_DOT_TYPES = [
  { value: 'square', label: '方块' },
  { value: 'dot', label: '圆形' },
] as const

const EC_LEVELS = [
  { value: 'L', label: 'L · 7%（容量最大）' },
  { value: 'M', label: 'M · 15%（推荐）' },
  { value: 'Q', label: 'Q · 25%' },
  { value: 'H', label: 'H · 30%（加 Logo 推荐）' },
] as const

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    return raw ? (JSON.parse(raw) as HistoryItem[]) : []
  } catch {
    return []
  }
}

function makeQR(style: StyleState, data: string): QRCodeStyling {
  return new QRCodeStyling({
    width: style.size,
    height: style.size,
    type: 'canvas',
    data: data || '码力二维码',
    margin: style.margin,
    qrOptions: { errorCorrectionLevel: style.ecLevel },
    image: style.logo ?? undefined,
    imageOptions: {
      crossOrigin: 'anonymous',
      margin: style.logoMargin,
      imageSize: style.logoSize,
      hideBackgroundDots: style.hideBgDots,
    },
    dotsOptions: { color: style.fgColor, type: style.dotType },
    backgroundOptions: { color: style.bgColor },
    cornersSquareOptions: { color: style.fgColor, type: style.cornerSquareType },
    cornersDotOptions: { color: style.fgColor, type: style.cornerDotType },
  })
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="h-9 font-mono text-xs" />
      </div>
    </div>
  )
}

export default function Generator() {
  const [content, setContent] = useState<ContentState>(DEFAULT_CONTENT)
  const [style, setStyle] = useState<StyleState>(DEFAULT_STYLE)
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory)
  const previewRef = useRef<HTMLDivElement>(null)
  const qrRef = useRef<QRCodeStyling | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)

  const payload = useMemo(() => buildPayload(content), [content])

  // 初始化 QR 实例
  useEffect(() => {
    const qr = makeQR(DEFAULT_STYLE, payload)
    qrRef.current = qr
    if (previewRef.current) {
      previewRef.current.innerHTML = ''
      qr.append(previewRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 内容 / 样式变化 → 防抖更新
  useEffect(() => {
    const t = window.setTimeout(() => {
      qrRef.current?.update({
        data: payload || '码力二维码',
        width: style.size,
        height: style.size,
        margin: style.margin,
        qrOptions: { errorCorrectionLevel: style.ecLevel },
        image: style.logo ?? undefined,
        imageOptions: {
          crossOrigin: 'anonymous',
          margin: style.logoMargin,
          imageSize: style.logoSize,
          hideBackgroundDots: style.hideBgDots,
        },
        dotsOptions: { color: style.fgColor, type: style.dotType },
        backgroundOptions: { color: style.bgColor },
        cornersSquareOptions: { color: style.fgColor, type: style.cornerSquareType },
        cornersDotOptions: { color: style.fgColor, type: style.cornerDotType },
      })
    }, 200)
    return () => window.clearTimeout(t)
  }, [payload, style])

  const patchContent = useCallback(<K extends keyof ContentState>(key: K, value: ContentState[K]) => {
    setContent((c) => ({ ...c, [key]: value }))
  }, [])

  const patchStyle = useCallback(<K extends keyof StyleState>(key: K, value: StyleState[K]) => {
    setStyle((s) => ({ ...s, [key]: value }))
  }, [])

  const handleLogoUpload = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      patchStyle('logo', reader.result as string)
      if (style.ecLevel !== 'H' && style.ecLevel !== 'Q') {
        patchStyle('ecLevel', 'H')
        toast.info('已自动将容错级别调整为 H，确保加 Logo 后仍可识别')
      }
    }
    reader.readAsDataURL(file)
  }

  const blobToDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result as string)
      r.onerror = reject
      r.readAsDataURL(blob)
    })

  const pushHistory = async () => {
    try {
      const raw = await qrRef.current?.getRawData('png')
      if (!raw) return
      const blob = raw instanceof Blob ? raw : new Blob([raw])
      const thumb = await blobToDataUrl(blob)
      const item: HistoryItem = {
        id: `${Date.now()}`,
        createdAt: Date.now(),
        typeLabel: CONTENT_TYPE_LABELS[content.type],
        snippet: payload.slice(0, 80),
        thumb,
        content,
        style,
      }
      setHistory((h) => {
        const next = [item, ...h].slice(0, MAX_HISTORY)
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
        return next
      })
    } catch {
      /* 历史记录失败不影响下载 */
    }
  }

  const handleDownload = async (ext: 'png' | 'jpeg' | 'svg') => {
    if (!payload) {
      toast.error('请先填写二维码内容')
      return
    }
    await qrRef.current?.download({ name: `qrcode-${Date.now()}`, extension: ext })
    await pushHistory()
    toast.success(`已下载 ${ext.toUpperCase()} 图片`)
  }

  const handleCopy = async () => {
    if (!payload) {
      toast.error('请先填写二维码内容')
      return
    }
    try {
      const raw = await qrRef.current?.getRawData('png')
      if (!raw) throw new Error('empty')
      const blob = raw instanceof Blob ? raw : new Blob([raw])
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast.success('二维码图片已复制到剪贴板')
    } catch {
      toast.error('复制失败，浏览器可能不支持，请使用下载')
    }
  }

  const restoreHistory = (item: HistoryItem) => {
    setContent(item.content)
    setStyle(item.style)
    toast.success('已恢复该历史记录的内容与样式')
  }

  const clearHistory = () => {
    setHistory([])
    localStorage.removeItem(HISTORY_KEY)
  }

  const renderTypeForm = () => {
    switch (content.type) {
      case 'text':
        return (
          <div className="space-y-1.5">
            <Label>文本内容</Label>
            <Textarea
              rows={4}
              placeholder="输入任意文本，扫码后原样显示"
              value={content.text}
              onChange={(e) => patchContent('text', e.target.value)}
            />
          </div>
        )
      case 'url':
        return (
          <div className="space-y-1.5">
            <Label>链接地址</Label>
            <Input
              placeholder="https://example.com"
              value={content.url}
              onChange={(e) => patchContent('url', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">未填写协议时会自动补全 https://</p>
          </div>
        )
      case 'wifi':
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>网络名称（SSID）</Label>
              <Input
                placeholder="WiFi 名称"
                value={content.wifi.ssid}
                onChange={(e) => patchContent('wifi', { ...content.wifi, ssid: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>加密方式</Label>
                <Select
                  value={content.wifi.encryption}
                  onValueChange={(v) => patchContent('wifi', { ...content.wifi, encryption: v as 'WPA' | 'WEP' | 'nopass' })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WPA">WPA / WPA2</SelectItem>
                    <SelectItem value="WEP">WEP</SelectItem>
                    <SelectItem value="nopass">无密码</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>密码</Label>
                <Input
                  type="text"
                  placeholder="WiFi 密码"
                  disabled={content.wifi.encryption === 'nopass'}
                  value={content.wifi.password}
                  onChange={(e) => patchContent('wifi', { ...content.wifi, password: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="wifi-hidden"
                checked={content.wifi.hidden}
                onCheckedChange={(v) => patchContent('wifi', { ...content.wifi, hidden: v })}
              />
              <Label htmlFor="wifi-hidden" className="cursor-pointer text-sm font-normal">隐藏网络（Hidden SSID）</Label>
            </div>
          </div>
        )
      case 'vcard':
        return (
          <div className="grid grid-cols-2 gap-3">
            {([
              ['name', '姓名 *'], ['phone', '手机 *'], ['org', '公司'], ['title', '职位'],
              ['email', '邮箱'], ['url', '网址'],
            ] as const).map(([key, label]) => (
              <div className="space-y-1.5" key={key}>
                <Label>{label}</Label>
                <Input
                  value={content.vcard[key]}
                  onChange={(e) => patchContent('vcard', { ...content.vcard, [key]: e.target.value })}
                />
              </div>
            ))}
            <div className="col-span-2 space-y-1.5">
              <Label>地址</Label>
              <Input
                value={content.vcard.address}
                onChange={(e) => patchContent('vcard', { ...content.vcard, address: e.target.value })}
              />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground">扫码后可直接保存到手机通讯录（vCard 格式）</p>
          </div>
        )
      case 'phone':
        return (
          <div className="space-y-1.5">
            <Label>电话号码</Label>
            <Input
              placeholder="+86 138 0000 0000"
              value={content.phone}
              onChange={(e) => patchContent('phone', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">扫码后直接唤起拨号</p>
          </div>
        )
      case 'sms':
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>接收号码</Label>
              <Input
                placeholder="手机号"
                value={content.smsNumber}
                onChange={(e) => patchContent('smsNumber', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>短信内容（可选）</Label>
              <Textarea
                rows={2}
                value={content.smsMessage}
                onChange={(e) => patchContent('smsMessage', e.target.value)}
              />
            </div>
          </div>
        )
      case 'email':
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>收件邮箱</Label>
              <Input
                placeholder="name@example.com"
                value={content.emailTo}
                onChange={(e) => patchContent('emailTo', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>主题（可选）</Label>
              <Input
                value={content.emailSubject}
                onChange={(e) => patchContent('emailSubject', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>正文（可选）</Label>
              <Textarea
                rows={2}
                value={content.emailBody}
                onChange={(e) => patchContent('emailBody', e.target.value)}
              />
            </div>
          </div>
        )
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      {/* 左侧：内容 + 美化 */}
      <div className="space-y-6">
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">1. 选择内容类型</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs value={content.type} onValueChange={(v) => patchContent('type', v as ContentType)}>
              <TabsList className="grid h-auto w-full grid-cols-7 gap-1">
                {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[]).map((t) => {
                  const Icon = TYPE_ICONS[t]
                  return (
                    <TabsTrigger key={t} value={t} className="flex flex-col gap-1 py-2 text-xs">
                      <Icon className="h-4 w-4" />
                      {CONTENT_TYPE_LABELS[t]}
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            </Tabs>
            {renderTypeForm()}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">2. 美化样式</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <ColorField label="前景色" value={style.fgColor} onChange={(v) => patchStyle('fgColor', v)} />
              <ColorField label="背景色" value={style.bgColor} onChange={(v) => patchStyle('bgColor', v)} />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">码点样式</Label>
                <Select value={style.dotType} onValueChange={(v) => patchStyle('dotType', v as StyleState['dotType'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOT_TYPES.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">定位格外框</Label>
                <Select value={style.cornerSquareType} onValueChange={(v) => patchStyle('cornerSquareType', v as StyleState['cornerSquareType'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CORNER_SQUARE_TYPES.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">定位格内点</Label>
                <Select value={style.cornerDotType} onValueChange={(v) => patchStyle('cornerDotType', v as StyleState['cornerDotType'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CORNER_DOT_TYPES.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <Label className="text-xs text-muted-foreground">图片尺寸</Label>
                  <span className="text-xs font-mono text-muted-foreground">{style.size}px</span>
                </div>
                <Slider min={200} max={1200} step={50} value={[style.size]} onValueChange={([v]) => patchStyle('size', v)} />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <Label className="text-xs text-muted-foreground">边距</Label>
                  <span className="text-xs font-mono text-muted-foreground">{style.margin} 格</span>
                </div>
                <Slider min={0} max={10} step={1} value={[style.margin]} onValueChange={([v]) => patchStyle('margin', v)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">容错级别</Label>
              <Select value={style.ecLevel} onValueChange={(v) => patchStyle('ecLevel', v as StyleState['ecLevel'])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EC_LEVELS.map((l) => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>中心 Logo</Label>
                {style.logo && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={() => patchStyle('logo', null)}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> 移除
                  </Button>
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
              />
              <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                  <ImagePlus className="mr-1.5 h-4 w-4" />
                  {style.logo ? '更换 Logo' : '上传 Logo'}
                </Button>
                {style.logo && (
                  <img src={style.logo} alt="logo" className="h-10 w-10 rounded-md border object-contain" />
                )}
              </div>
              {style.logo && (
                <div className="space-y-4 pt-1">
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <Label className="text-xs text-muted-foreground">Logo 大小</Label>
                      <span className="text-xs font-mono text-muted-foreground">{Math.round(style.logoSize * 100)}%</span>
                    </div>
                    <Slider min={0.15} max={0.5} step={0.05} value={[style.logoSize]} onValueChange={([v]) => patchStyle('logoSize', v)} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id="hide-dots"
                      checked={style.hideBgDots}
                      onCheckedChange={(v) => patchStyle('hideBgDots', v)}
                    />
                    <Label htmlFor="hide-dots" className="cursor-pointer text-sm font-normal">隐藏 Logo 背后的码点</Label>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 右侧：预览 + 下载 + 历史 */}
      <div className="space-y-6">
        <Card className="sticky top-6">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">3. 预览与下载</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-hidden rounded-xl border bg-white p-4 shadow-inner">
              <div
                ref={previewRef}
                className="mx-auto w-full max-w-[280px] [&>canvas]:h-auto [&>canvas]:w-full [&>svg]:h-auto [&>svg]:w-full"
              />
            </div>
            {!payload && (
              <p className="text-center text-xs text-amber-600">填写左侧内容后，二维码将实时更新</p>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Button onClick={() => handleDownload('png')} className="bg-emerald-600 hover:bg-emerald-700">
                <Download className="mr-1 h-4 w-4" /> PNG
              </Button>
              <Button variant="outline" onClick={() => handleDownload('jpeg')}>JPG</Button>
              <Button variant="outline" onClick={() => handleDownload('svg')}>SVG</Button>
            </div>
            <Button variant="secondary" className="w-full" onClick={handleCopy}>
              <Copy className="mr-1.5 h-4 w-4" /> 复制图片到剪贴板
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              下载尺寸 {style.size} × {style.size} px · 容错 {style.ecLevel}
            </p>
          </CardContent>
        </Card>

        {history.length > 0 && (
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <History className="h-4 w-4" /> 最近生成
              </CardTitle>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearHistory}>清空</Button>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-4 gap-2">
                {history.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => restoreHistory(item)}
                    title={`${item.typeLabel} · ${item.snippet}`}
                    className="group relative overflow-hidden rounded-lg border transition hover:border-emerald-500 hover:shadow"
                  >
                    <img src={item.thumb} alt={item.snippet} className="aspect-square w-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                      <RotateCcw className="h-4 w-4 text-white" />
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">点击缩略图可恢复对应内容与样式</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
