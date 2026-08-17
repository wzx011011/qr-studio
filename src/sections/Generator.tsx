import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCodeStyling from 'qr-code-styling'
import {
  Type, Link2, Wifi, ContactRound, Phone, MessageSquare, Mail, FileText,
  Download, Copy, ImagePlus, Trash2, History, RotateCcw, Save, LogIn, ClipboardList, Newspaper,
  ListTree, Image as ImageIcon, Film, CircleDashed, MessageCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Link } from 'react-router'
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
import FileDropzone from '@/components/FileDropzone'
import { useAuth } from '@/context/AuthContext'
import { buildPayload } from '@/lib/qr-payload'
import { getShareUrl, formatFileSize } from '@/lib/share'
import { createCode, updateCode, type QrRecord } from '@/api/codes'
import { uploadFile } from '@/api/upload'
import { ApiError } from '@/lib/http'
import StylePresets from '@/components/StylePresets'
import FormDesigner from '@/components/FormDesigner'
import BlockEditor from '@/components/BlockEditor'
import { INDUSTRY_TEMPLATES, type IndustryTemplate } from '@/lib/templates'
import { genWxaCode } from '@/api/wx'
import {
  CONTENT_TYPE_LABELS, DEFAULT_CONTENT, DEFAULT_STYLE,
  type Block, type ContentState, type ContentType, type DirectoryContent, type DirectoryItem,
  type FormDefinition, type HistoryItem, type ImageContent, type MediaContent, type MediaItem,
  type PageContent, type PageStyle, type StylePreset, type StyleState, type WechatContent,
} from '@/types/qr'

const HISTORY_KEY = 'qr-studio-history'
const MAX_HISTORY = 12
const EDIT_KEY = 'qr-studio-edit'

const TYPE_ICONS: Record<ContentType, typeof Type> = {
  text: Type, url: Link2, wifi: Wifi, vcard: ContactRound,
  phone: Phone, sms: MessageSquare, email: Mail, file: FileText, form: ClipboardList, page: Newspaper,
  directory: ListTree, image: ImageIcon, media: Film, empty: CircleDashed, wechat: MessageCircle,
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

/** unix 秒 → datetime-local 输入框值 */
function toLocalInput(unix: number | null): string {
  if (!unix) return ''
  const d = new Date(unix * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 样式 → qr-code-styling 选项(渐变/定位角色/背景图) */
function qrStyleOptions(style: StyleState) {
  const g = style.fgGradient
  const dotsColor = g?.enabled
    ? ({ type: g.type, rotation: g.type === 'linear' ? Math.PI / 4 : 0, colorStops: [{ offset: 0, color: g.from }, { offset: 1, color: g.to }] } as unknown as string)
    : style.fgColor
  const corner = style.cornerColor || style.fgColor
  return {
    dotsOptions: { color: dotsColor, type: style.dotType },
    backgroundOptions: style.bgImage ? { image: style.bgImage } : { color: style.bgColor },
    cornersSquareOptions: { color: corner, type: style.cornerSquareType },
    cornersDotOptions: { color: corner, type: style.cornerDotType },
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
    ...qrStyleOptions(style),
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
  const { user } = useAuth()
  const [content, setContent] = useState<ContentState>(DEFAULT_CONTENT)
  const [style, setStyle] = useState<StyleState>(DEFAULT_STYLE)
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory)
  // 云端活码状态
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formDef, setFormDef] = useState<FormDefinition>({ fields: [] })
  const [pageBlocks, setPageBlocks] = useState<Block[]>([])
  const [pageStyle, setPageStyle] = useState<PageStyle>({})
  // 新类型内容
  const [dirItems, setDirItems] = useState<DirectoryItem[]>([])
  const [imageItems, setImageItems] = useState<{ url: string; caption?: string }[]>([])
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [wechatInfo, setWechatInfo] = useState<WechatContent>({})
  const [acodeUrl, setAcodeUrl] = useState('')
  const [acodeBusy, setAcodeBusy] = useState(false)
  // 高级设置(密码/过期/上限/webhook/分区/周期)
  const [accessPass, setAccessPass] = useState('')
  const [passDirty, setPassDirty] = useState(false)
  const [expireAt, setExpireAt] = useState('') // datetime-local 字符串
  const [scanLimit, setScanLimit] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [folder, setFolder] = useState('')
  const [taskFreq, setTaskFreq] = useState<'daily' | 'weekly' | ''>('')
  const [savedShareCode, setSavedShareCode] = useState<string | null>(null)
  const [fileMetas, setFileMetas] = useState<{ fileUrl: string; fileName: string; fileSize: number }[]>([])
  const [saving, setSaving] = useState(false)

  const previewRef = useRef<HTMLDivElement>(null)
  const qrRef = useRef<QRCodeStyling | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const bgImgInputRef = useRef<HTMLInputElement>(null)

  // 编辑模式:从 Dashboard 跳转过来时,sessionStorage 里带已有码
  useEffect(() => {
    const raw = sessionStorage.getItem(EDIT_KEY)
    if (!raw) return
    try {
      const rec = JSON.parse(raw) as QrRecord
      sessionStorage.removeItem(EDIT_KEY)
      setEditingId(rec.id)
      setSavedShareCode(rec.shareCode)
      if (rec.type === 'form') {
        setFormDef((rec.content as unknown as FormDefinition) ?? { fields: [] })
      } else if (rec.type === 'page') {
        setPageBlocks(((rec.content as unknown as PageContent)?.blocks) ?? [])
        setPageStyle((rec.content as unknown as PageContent)?.pageStyle ?? {})
      } else if (rec.type === 'directory') {
        setDirItems(((rec.content as unknown as DirectoryContent)?.items) ?? [])
      } else if (rec.type === 'image') {
        setImageItems(((rec.content as unknown as ImageContent)?.images) ?? [])
      } else if (rec.type === 'media') {
        setMediaItems(((rec.content as unknown as MediaContent)?.items) ?? [])
      } else if (rec.type === 'wechat') {
        setWechatInfo((rec.content as unknown as WechatContent) ?? {})
      } else if (rec.content) {
        setContent({ ...DEFAULT_CONTENT, ...rec.content })
      }
      if (rec.style) setStyle({ ...DEFAULT_STYLE, ...rec.style })
      if (rec.type === 'file' && rec.fileUrl) {
        const fc = rec.content as unknown as { files?: { url: string; name: string; size: number }[] } | null
        if (fc?.files?.length) {
          setFileMetas(fc.files.map((f) => ({ fileUrl: f.url, fileName: f.name, fileSize: f.size })))
        } else if (rec.fileUrl) {
          setFileMetas([{ fileUrl: rec.fileUrl, fileName: rec.fileName ?? '', fileSize: rec.fileSize ?? 0 }])
        }
      }
      // 高级设置回填(密码不回显, 留空=不修改)
      setPassDirty(false)
      setAccessPass('')
      setExpireAt(toLocalInput(rec.expireAt ?? null))
      setScanLimit(rec.scanLimit != null ? String(rec.scanLimit) : '')
      setWebhookUrl(rec.webhookUrl ?? '')
      setFolder(rec.folder ?? '')
      setTaskFreq((rec.taskFreq as 'daily' | 'weekly' | null) ?? '')
      toast.info(`正在编辑:${rec.title || CONTENT_TYPE_LABELS[rec.type]}`)
    } catch {
      /* ignore */
    }
  }, [])

  // file 类型的二维码内容 = 分享落地页 URL
  const LIVE_TYPES: ContentType[] = ['file', 'form', 'page', 'directory', 'image', 'media', 'empty', 'wechat']
  const payload = useMemo(() => {
    if (LIVE_TYPES.includes(content.type)) {
      return savedShareCode ? getShareUrl(savedShareCode) : ''
    }
    return buildPayload(content)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, savedShareCode])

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
        ...qrStyleOptions(style),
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

  // 一键套用模板(合并颜色 + 码型,不影响 logo/尺寸等)
  const applyPreset = useCallback((preset: StylePreset) => {
    setStyle((s) => ({ ...s, ...preset.style }))
  }, [])

  // 切换内容类型:清除云端编辑态(避免不同类型复用同一条码)
  const switchType = (t: ContentType) => {
    patchContent('type', t)
    if (editingId || savedShareCode) {
      setEditingId(null)
      setSavedShareCode(null)
      setFileMetas([])
    }
    setPageBlocks([])
    setPageStyle({})
    setDirItems([])
    setImageItems([])
    setMediaItems([])
    setWechatInfo({})
  }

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
      const blob = raw instanceof Blob ? raw : new Blob([raw as BlobPart])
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
      toast.error(
        content.type === 'file'
          ? '请先上传文件'
          : content.type === 'form' || content.type === 'page'
          ? '请先完成内容并保存为活码'
          : '请先填写二维码内容',
      )
      return
    }
    // 有文字标签时(PNG/JPG): 码图 + 底部文字条合成后下载
    if (style.labelText.trim() && ext !== 'svg') {
      try {
        const raw = await qrRef.current?.getRawData(ext)
        if (!raw) throw new Error('empty')
        const blob = raw instanceof Blob ? raw : new Blob([raw as BlobPart])
        const dataUrl = await blobToDataUrl(blob)
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const im = new Image()
          im.onload = () => res(im)
          im.onerror = rej
          im.src = dataUrl
        })
        const labelH = Math.round(style.size * 0.12)
        const canvas = document.createElement('canvas')
        canvas.width = style.size
        canvas.height = style.size + labelH
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = style.bgColor
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0)
        ctx.fillStyle = style.fgGradient.enabled ? style.fgGradient.from : style.fgColor
        ctx.font = `600 ${Math.round(labelH * 0.45)}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(style.labelText.trim(), canvas.width / 2, style.size + labelH / 2)
        const out = canvas.toDataURL(ext === 'png' ? 'image/png' : 'image/jpeg', 0.92)
        const a = document.createElement('a')
        a.href = out
        a.download = `qrcode-${Date.now()}.${ext}`
        a.click()
        await pushHistory()
        toast.success(`已下载 ${ext.toUpperCase()} 图片`)
        return
      } catch {
        /* 合成失败退回默认下载 */
      }
    }
    await qrRef.current?.download({ name: `qrcode-${Date.now()}`, extension: ext })
    await pushHistory()
    toast.success(`已下载 ${ext.toUpperCase()} 图片`)
  }

  const handleCopy = async () => {
    if (!payload) {
      toast.error(
        content.type === 'file'
          ? '请先上传文件'
          : content.type === 'form' || content.type === 'page'
          ? '请先完成内容并保存为活码'
          : '请先填写二维码内容',
      )
      return
    }
    try {
      const raw = await qrRef.current?.getRawData('png')
      if (!raw) throw new Error('empty')
      const blob = raw instanceof Blob ? raw : new Blob([raw as BlobPart])
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast.success('二维码图片已复制到剪贴板')
    } catch {
      toast.error('复制失败，浏览器可能不支持，请使用下载')
    }
  }

  // 高级设置字段(保存时随活码提交)
  const advancedFields = () => ({
    ...(passDirty ? { accessPass: accessPass.trim() || null } : {}),
    expireAt: expireAt ? Math.floor(new Date(expireAt).getTime() / 1000) : null,
    scanLimit: scanLimit ? Number(scanLimit) : null,
    webhookUrl: webhookUrl.trim() || null,
    folder: folder.trim() || null,
    taskFreq: taskFreq || null,
  })

  // 生成微信小程序码(scene=活码 shareCode)
  const onGenAcode = async () => {
    if (!savedShareCode) return
    setAcodeBusy(true)
    try {
      const { dataUrl } = await genWxaCode(savedShareCode, wechatInfo.path || undefined)
      setAcodeUrl(dataUrl)
      toast.success('小程序码已生成')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '生成失败(需小程序已发布)')
    } finally {
      setAcodeBusy(false)
    }
  }

  // 行业模板一键套用
  const applyTemplate = (t: IndustryTemplate) => {    patchContent('type', t.type)
    if (t.formDef) setFormDef(t.formDef)
    if (t.blocks) setPageBlocks(t.blocks)
    if (t.style) setStyle((s) => ({ ...s, ...t.style }))
    setEditingId(null)
    setSavedShareCode(null)
    setFileMetas([])
    toast.success(`已套用模板「${t.name}」, 可继续修改`)
  }

  // file 类型:上传文件 → 自动创建/更新活码
  // file 类型: 多文件上传 → 合并成一个活码(扫码看文件列表)
  const handleFileUpload = async (files: File[]) => {
    if (!user) {
      toast.error('文件活码需要登录，请先登录')
      return
    }
    if (!files.length) return
    try {
      setSaving(true)
      const metas: { fileUrl: string; fileName: string; fileSize: number }[] = []
      for (const f of files.slice(0, 20)) {
        const up = await uploadFile(f)
        metas.push({ fileUrl: up.fileUrl, fileName: up.fileName, fileSize: up.fileSize })
      }
      const fileContent = { files: metas.map((m) => ({ url: m.fileUrl, name: m.fileName, size: m.fileSize })) }
      let shareCode: string
      if (editingId) {
        const { code } = await updateCode(editingId, {
          type: 'file', fileUrl: metas[0].fileUrl, fileName: metas[0].fileName, fileSize: metas[0].fileSize,
          content: fileContent as unknown as ContentState, ...advancedFields(),
        })
        shareCode = code.shareCode
      } else {
        const { code } = await createCode({
          type: 'file', fileUrl: metas[0].fileUrl, fileName: metas[0].fileName, fileSize: metas[0].fileSize,
          content: fileContent as unknown as ContentState, style, ...advancedFields(),
        })
        setEditingId(code.id)
        shareCode = code.shareCode
      }
      setSavedShareCode(shareCode)
      setFileMetas(metas)
      toast.success(`${metas.length} 个文件已上传，二维码已生成`)
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '上传失败')
    } finally {
      setSaving(false)
    }
  }

  // 非 file 类型:存为活码(可扫码、内容可改)
  const saveToCloud = async () => {
    if (!user) {
      toast.error('请先登录')
      return
    }
    const isForm = content.type === 'form'
    const isPage = content.type === 'page'
    // 各类型内容体与校验
    let liveContent: ContentState | null = null
    if (isForm) {
      if (formDef.fields.length === 0) {
        toast.error('请先添加至少一个表单字段')
        return
      }
      liveContent = formDef as unknown as ContentState
    } else if (isPage) {
      if (pageBlocks.length === 0) {
        toast.error('请先添加至少一个内容区块')
        return
      }
      liveContent = { blocks: pageBlocks, pageStyle } as unknown as ContentState
    } else if (content.type === 'directory') {
      const valid = dirItems.filter((d) => d.title.trim() && d.shareCode.trim())
      if (valid.length === 0) {
        toast.error('请至少添加一条有效的目录项(标题+分享码)')
        return
      }
      liveContent = { items: valid } as unknown as ContentState
    } else if (content.type === 'image') {
      const valid = imageItems.filter((im) => im.url)
      if (valid.length === 0) {
        toast.error('请先上传至少一张图片')
        return
      }
      liveContent = { images: valid } as unknown as ContentState
    } else if (content.type === 'media') {
      const valid = mediaItems.filter((m) => m.url)
      if (valid.length === 0) {
        toast.error('请先上传至少一个音视频文件')
        return
      }
      liveContent = { items: valid } as unknown as ContentState
    } else if (content.type === 'wechat') {
      liveContent = wechatInfo as unknown as ContentState
    } else if (content.type === 'empty') {
      liveContent = { type: 'empty' } as unknown as ContentState
    } else if (!payload) {
      toast.error('请先填写内容')
      return
    }
    try {
      setSaving(true)
      const body =
        liveContent != null
          ? { type: content.type, content: liveContent, style, ...advancedFields() }
          : { type: content.type, content, style, ...advancedFields() }
      let shareCode: string
      if (editingId) {
        const { code } = await updateCode(editingId, body)
        shareCode = code.shareCode
        toast.success('活码内容已更新')
      } else {
        const { code } = await createCode(body)
        setEditingId(code.id)
        shareCode = code.shareCode
        toast.success('已存为活码')
      }
      setSavedShareCode(shareCode)
      try {
        await navigator.clipboard.writeText(getShareUrl(shareCode))
        toast.success('分享链接已复制')
      } catch {
        /* 复制失败不影响 */
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const restoreHistory = (item: HistoryItem) => {
    setContent(item.content)
    setStyle(item.style)
    setEditingId(null)
    setSavedShareCode(null)
    setFileMetas([])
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
      case 'file':
        return (
          <div className="space-y-3">
            {!user ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                文件活码需要登录。请先 <Link to="/login" className="font-medium underline">登录</Link> 或 <Link to="/register" className="font-medium underline">注册</Link>。
              </div>
            ) : (
              <FileDropzone
                onFile={(f) => handleFileUpload([f])}
                onFiles={handleFileUpload}
                multiple
                disabled={saving}
                title={saving ? '上传中…' : '点击选择或拖拽文件到这里(可多选)'}
                hint="支持任意格式,可一次选多个文件合并成一个码,单文件 ≤ 50MB。"
              />
            )}
            {fileMetas.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p className="text-xs text-muted-foreground">已上传 {fileMetas.length} 个文件:</p>
                {fileMetas.map((m, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate font-medium">{m.fileName}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(m.fileSize)}</span>
                  </div>
                ))}
                {savedShareCode && (
                  <p className="truncate text-xs text-emerald-600">{getShareUrl(savedShareCode)}</p>
                )}
              </div>
            )}
          </div>
        )
      case 'form':
        return (
          <div className="space-y-3">
            {!user ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                表单码需要登录。请先 <Link to="/login" className="font-medium underline">登录</Link> 或 <Link to="/register" className="font-medium underline">注册</Link>。
              </div>
            ) : (
              <FormDesigner value={formDef} onChange={setFormDef} />
            )}
            <p className="text-xs text-muted-foreground">设计字段,保存为活码后扫码即可填写;二维码不变,字段可随时修改。</p>
          </div>
        )
      case 'page':
        return (
          <div className="space-y-3">
            {!user ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                图文页需要登录。请先 <Link to="/login" className="font-medium underline">登录</Link> 或 <Link to="/register" className="font-medium underline">注册</Link>。
              </div>
            ) : (
              <>
                <BlockEditor value={pageBlocks} onChange={setPageBlocks} />
                {/* 落地页样式 */}
                <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs font-medium text-muted-foreground">落地页样式</p>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Label className="text-xs">背景色</Label>
                      <input
                        type="color"
                        value={pageStyle.bgColor || '#ffffff'}
                        onChange={(e) => setPageStyle((s) => ({ ...s, bgColor: e.target.value }))}
                        className="h-8 w-10 cursor-pointer rounded border"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        id="page-nav"
                        checked={!!pageStyle.showNav}
                        onCheckedChange={(v) => setPageStyle((s) => ({ ...s, showNav: v }))}
                      />
                      <Label htmlFor="page-nav" className="cursor-pointer text-sm font-normal">导航条(标题锚点)</Label>
                    </div>
                  </div>
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground">拼装图文区块,保存为活码后扫码即可查看;二维码不变,内容可随时修改。</p>
          </div>
        )

      case 'directory':
        return (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">目录码: 一个二维码汇总多个活码(产品目录/设备台账/景点导航)。填写子码的分享码(在 Dashboard 复制链接末尾 8 位)。</p>
            {dirItems.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_120px_32px] items-center gap-2">
                <Input
                  placeholder={`条目 ${i + 1} 标题`}
                  value={it.title}
                  onChange={(e) => setDirItems((arr) => arr.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                />
                <Input
                  placeholder="分享码"
                  value={it.shareCode}
                  onChange={(e) => setDirItems((arr) => arr.map((x, j) => (j === i ? { ...x, shareCode: e.target.value.trim() } : x)))}
                  className="font-mono"
                />
                <Button size="icon" variant="ghost" className="text-destructive" onClick={() => setDirItems((arr) => arr.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => setDirItems((arr) => [...arr, { title: '', shareCode: '' }])}>
              + 添加条目
            </Button>
          </div>
        )

      case 'image':
        return (
          <div className="space-y-3">
            <FileDropzone
              onFile={async (f) => {
                if (!f.type.startsWith('image/')) return toast.error('请选择图片文件')
                try {
                  const up = await uploadFile(f)
                  setImageItems((arr) => [...arr, { url: up.fileUrl, caption: '' }])
                } catch {
                  toast.error('上传失败')
                }
              }}
              accept="image/*"
              title="点击或拖拽上传图片"
              hint="支持多张,扫码后逐张展示"
            />
            {imageItems.map((im, i) => (
              <div key={i} className="flex items-center gap-2">
                <img src={im.url} alt="" className="h-12 w-12 rounded border object-cover" />
                <Input
                  placeholder="图片说明(可选)"
                  value={im.caption ?? ''}
                  onChange={(e) => setImageItems((arr) => arr.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))}
                  className="h-8 text-sm"
                />
                <Button size="icon" variant="ghost" className="text-destructive" onClick={() => setImageItems((arr) => arr.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )

      case 'media':
        return (
          <div className="space-y-3">
            <FileDropzone
              onFile={async (f) => {
                const kind = f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : null
                if (!kind) return toast.error('请选择视频或音频文件')
                try {
                  const up = await uploadFile(f)
                  setMediaItems((arr) => [...arr, { url: up.fileUrl, name: up.fileName, kind: kind as 'video' | 'audio' }])
                } catch {
                  toast.error('上传失败')
                }
              }}
              accept="video/*,audio/*"
              title="点击或拖拽上传音视频"
              hint="支持多个,扫码后在线播放"
            />
            {mediaItems.map((m, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span>{m.kind === 'video' ? '🎬' : '🎵'}</span>
                <span className="min-w-0 flex-1 truncate">{m.name}</span>
                <Button size="icon" variant="ghost" className="text-destructive" onClick={() => setMediaItems((arr) => arr.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )

      case 'wechat':
        return (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">微信码: 保存为活码后, 可生成「微信小程序码」(扫码直达小程序落地页, 需小程序已发布); 或填写信息卡片引导用户在微信中打开。</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>名称</Label>
                <Input placeholder="如: 我的小程序" value={wechatInfo.name ?? ''} onChange={(e) => setWechatInfo((w) => ({ ...w, name: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>AppID(可选)</Label>
                <Input placeholder="wx1234567890" value={wechatInfo.appId ?? ''} onChange={(e) => setWechatInfo((w) => ({ ...w, appId: e.target.value }))} />
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label>页面路径(可选)</Label>
                <Input placeholder="pages/index/index?id=1" value={wechatInfo.path ?? ''} onChange={(e) => setWechatInfo((w) => ({ ...w, path: e.target.value }))} />
              </div>
            </div>
            {savedShareCode && (
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <Button
                    type="button" size="sm" variant="outline"
                    disabled={acodeBusy}
                    onClick={onGenAcode}
                  >
                    {acodeBusy ? '生成中…' : '生成微信小程序码'}
                  </Button>
                  {acodeUrl && (
                    <a href={acodeUrl} download={`wxacode-${savedShareCode}.png`} className="text-xs text-emerald-600 underline">
                      下载 PNG
                    </a>
                  )}
                </div>
                {acodeUrl && <img src={acodeUrl} alt="小程序码" className="h-44 w-44 rounded-lg border" />}
                <p className="text-[11px] text-muted-foreground">scene={savedShareCode}(扫码进入小程序后由小程序解析并打开对应落地页)</p>
              </div>
            )}
          </div>
        )

      case 'empty':
        return (
          <div className="space-y-2 rounded-lg border border-dashed p-6 text-center">
            <p className="text-3xl">📭</p>
            <p className="font-medium">空码: 先印刷,后绑定内容</p>
            <p className="text-xs text-muted-foreground">现在生成二维码并印刷, 之后在 Dashboard 编辑此码填入内容, 印好的码立即生效。</p>
          </div>
        )
    }
  }

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[1fr_380px]">
      {/* 左侧：内容 + 美化 */}
      <div className="min-w-0 space-y-6">
        {/* 模板市场 */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">⚡ 行业模板(一键套用)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {INDUSTRY_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="rounded-lg border p-3 text-left transition hover:border-emerald-500 hover:shadow-sm"
                >
                  <span className="text-xl">{t.icon}</span>
                  <p className="mt-1 text-sm font-medium">{t.name}</p>
                  <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{t.desc}</p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">1. 选择内容类型</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs value={content.type} onValueChange={(v) => switchType(v as ContentType)}>
              <TabsList className="grid h-auto w-full min-w-0 grid-cols-5 gap-1 sm:grid-cols-10">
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
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">样式模板(一键美化,可继续微调)</Label>
              <StylePresets current={style} onApply={applyPreset} />
            </div>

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

            {/* ===== 高级样式(参考草料美化) ===== */}
            <Separator />
            <div className="space-y-4">
              <Label className="text-xs font-medium text-muted-foreground">高级样式</Label>

              {/* 前景渐变 */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Switch
                    id="fg-grad"
                    checked={style.fgGradient.enabled}
                    onCheckedChange={(v) => patchStyle('fgGradient', { ...style.fgGradient, enabled: v })}
                  />
                  <Label htmlFor="fg-grad" className="cursor-pointer text-sm font-normal">码点渐变色</Label>
                </div>
                {style.fgGradient.enabled && (
                  <div className="flex items-center gap-2">
                    <input type="color" value={style.fgGradient.from} onChange={(e) => patchStyle('fgGradient', { ...style.fgGradient, from: e.target.value })} className="h-8 w-10 cursor-pointer rounded border" />
                    <span className="text-xs text-muted-foreground">→</span>
                    <input type="color" value={style.fgGradient.to} onChange={(e) => patchStyle('fgGradient', { ...style.fgGradient, to: e.target.value })} className="h-8 w-10 cursor-pointer rounded border" />
                    <Select value={style.fgGradient.type} onValueChange={(v) => patchStyle('fgGradient', { ...style.fgGradient, type: v as 'linear' | 'radial' })}>
                      <SelectTrigger className="h-8 w-24 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="linear">线性</SelectItem>
                        <SelectItem value="radial">径向</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* 定位角独立颜色 */}
              <div className="flex items-center gap-2">
                <Switch
                  id="corner-color"
                  checked={style.cornerColor != null}
                  onCheckedChange={(v) => patchStyle('cornerColor', v ? '#f59e0b' : null)}
                />
                <Label htmlFor="corner-color" className="cursor-pointer text-sm font-normal">定位角独立配色</Label>
                {style.cornerColor != null && (
                  <input type="color" value={style.cornerColor} onChange={(e) => patchStyle('cornerColor', e.target.value)} className="ml-auto h-8 w-10 cursor-pointer rounded border" />
                )}
              </div>

              {/* 背景图 */}
              <div className="flex items-center gap-2">
                <input
                  ref={bgImgInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (!f) return
                    const reader = new FileReader()
                    reader.onload = () => patchStyle('bgImage', reader.result as string)
                    reader.readAsDataURL(f)
                  }}
                />
                <Button variant="outline" size="sm" onClick={() => bgImgInputRef.current?.click()}>
                  {style.bgImage ? '更换背景图' : '上传背景图'}
                </Button>
                {style.bgImage && (
                  <>
                    <img src={style.bgImage} alt="" className="h-8 w-12 rounded border object-cover" />
                    <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={() => patchStyle('bgImage', null)}>移除</Button>
                  </>
                )}
              </div>

              {/* 码下文字标签 */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">码下方文字(随码一起导出)</Label>
                <Input
                  placeholder="如: 扫码查看详情"
                  value={style.labelText}
                  onChange={(e) => patchStyle('labelText', e.target.value)}
                  maxLength={20}
                  className="h-9"
                />
              </div>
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

        {/* 高级设置(密码/过期/上限/webhook) */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">高级设置(可选)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">访问密码(扫码先输密码)</Label>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    placeholder={passDirty ? '留空则清除密码' : '不设置'}
                    value={accessPass}
                    onChange={(e) => { setAccessPass(e.target.value); setPassDirty(true) }}
                    className="h-9"
                  />
                  {passDirty && (
                    <Button type="button" size="sm" variant="ghost" className="h-9 px-2 text-xs" onClick={() => { setAccessPass(''); setPassDirty(false) }}>
                      撤销
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">过期时间(到期失效)</Label>
                <Input
                  type="datetime-local"
                  value={expireAt}
                  onChange={(e) => setExpireAt(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">扫码上限(次)</Label>
                <Input
                  type="number"
                  min={1}
                  placeholder="不限"
                  value={scanLimit}
                  onChange={(e) => setScanLimit(e.target.value)}
                  className="h-9"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Webhook 回调(表单提交时 POST 通知第三方)</Label>
              <Input
                placeholder="https://your-service.com/hook (选填)"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">分区/文件夹(Dashboard 分组)</Label>
                <Input
                  placeholder="如: 2026活动 (选填)"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className="h-9"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">周期任务(表单码定期检查提醒)</Label>
                <Select value={taskFreq || 'none'} onValueChange={(v) => setTaskFreq(v === 'none' ? '' : (v as 'daily' | 'weekly'))}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">不启用</SelectItem>
                    <SelectItem value="daily">每日一次</SelectItem>
                    <SelectItem value="weekly">每周一次</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 右侧：预览 + 下载 + 活码 + 历史 */}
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
              {style.labelText.trim() && (
                <p
                  className="mt-1 text-center font-semibold"
                  style={{ color: style.fgGradient.enabled ? style.fgGradient.from : style.fgColor, fontSize: 13 }}
                >
                  {style.labelText.trim()}
                </p>
              )}
            </div>
            {!payload && (
              <p className="text-center text-xs text-amber-600">
                {content.type === 'file'
                  ? '上传文件后，二维码将自动生成'
                  : content.type === 'form' || content.type === 'page'
                  ? '完成内容并保存为活码后，二维码将生成'
                  : '填写左侧内容后，二维码将实时更新'}
              </p>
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

            {/* 活码:文件类型上传即生成;其他类型可手动存为活码 */}
            {content.type === 'file' ? (
              savedShareCode ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <p className="font-medium text-emerald-700">✓ 活码已生成，扫码即可下载文件</p>
                  <p className="mt-1 truncate text-emerald-600">{getShareUrl(savedShareCode)}</p>
                </div>
              ) : null
            ) : user ? (
              <Button
                variant="outline"
                className="w-full"
                onClick={saveToCloud}
                disabled={saving || (LIVE_TYPES.includes(content.type) && content.type !== 'form' && content.type !== 'page' ? false : content.type === 'form' ? formDef.fields.length === 0 : content.type === 'page' ? pageBlocks.length === 0 : !payload)}
              >
                <Save className="mr-1.5 h-4 w-4" />
                {saving
                  ? '保存中…'
                  : editingId
                  ? '更新活码内容'
                  : content.type === 'form'
                  ? '生成表单活码'
                  : content.type === 'page'
                  ? '生成图文页活码'
                  : '存为活码（扫码可改）'}
              </Button>
            ) : (
              <Button variant="outline" className="w-full" asChild>
                <Link to="/login">
                  <LogIn className="mr-1.5 h-4 w-4" /> 登录后可存为活码
                </Link>
              </Button>
            )}
            {savedShareCode && content.type !== 'file' && (
              <p className="break-all text-center text-xs text-emerald-600">{getShareUrl(savedShareCode)}</p>
            )}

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
