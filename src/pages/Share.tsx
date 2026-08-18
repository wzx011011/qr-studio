import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import {
  ExternalLink, Download, FileText, Wifi, Phone, Mail, MessageSquare, ContactRound, Lock,
} from 'lucide-react'
import { getShare, recordScan, unlockShare, getPublicRecords, askAi, type ShareData } from '@/api/share'
import { ApiError } from '@/lib/http'
import { formatFileSize } from '@/lib/share'
import { buildPayload } from '@/lib/qr-payload'
import FormFiller from '@/components/FormFiller'
import type {
  Block, DirectoryContent, FileContent, FormDefinition, ImageContent, MediaContent, PageContent, PageStyle, WechatContent,
} from '@/types/qr'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export default function Share() {
  const { code } = useParams<{ code: string }>()
  const [data, setData] = useState<ShareData | null>(null)
  const [err, setErr] = useState('')
  const [pass, setPass] = useState('')
  const [unlockErr, setUnlockErr] = useState('')
  const [unlocking, setUnlocking] = useState(false)

  useEffect(() => {
    if (!code) return
    getShare(code)
      .then(({ code: c }) => {
        setData(c)
        // 密码保护/过期/达上限时不计扫码; 正常浏览才记录
        if (!c.hasPass && !c.expired && !c.limitReached) {
          recordScan(code).catch(() => {})
        }
      })
      .catch((e) => setErr(e instanceof ApiError ? e.message : '加载失败'))
  }, [code])

  if (err) {
    return <Centered>😳 {err}</Centered>
  }
  if (!data) {
    return <Centered>加载中…</Centered>
  }

  if (data.expired) {
    return <Centered>⏰ 该二维码已过期，请联系发布方获取新码</Centered>
  }
  if (data.limitReached) {
    return <Centered>🏁 该二维码的扫码次数已达上限（{data.scanLimit} 次）</Centered>
  }
  if (data.hasPass) {
    const handleUnlock = async () => {
      if (!code) return
      setUnlockErr('')
      setUnlocking(true)
      try {
        const { code: c } = await unlockShare(code, pass)
        setData(c)
        recordScan(code).catch(() => {})
      } catch (e) {
        setUnlockErr(e instanceof ApiError ? e.message : '解锁失败')
      } finally {
        setUnlocking(false)
      }
    }
    return (
      <div className="min-h-screen bg-muted/30">
        <div className="mx-auto max-w-sm space-y-4 px-4 py-20">
          <Card>
            <CardContent className="space-y-4 p-6 text-center">
              <Lock className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="font-medium">该内容已加密保护</p>
              <Input
                type="password"
                placeholder="请输入访问密码"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
              />
              {unlockErr && <p className="text-sm text-destructive">{unlockErr}</p>}
              <Button className="w-full bg-emerald-600 hover:bg-emerald-700" onClick={handleUnlock} disabled={unlocking || !pass}>
                {unlocking ? '解锁中…' : '解锁查看'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-lg space-y-4 px-4 py-10">
        {data.title && <h1 className="text-center text-xl font-bold">{data.title}</h1>}
        <Card>
          <CardContent className="p-5">{renderContent(data, code!)}</CardContent>
        </Card>
        {data.aiReady && (data.type === 'form' || data.type === 'page') && code && (
          <AiAskBox code={code} />
        )}
        <p className="text-center text-xs text-muted-foreground">
          已扫码 {data.scanCount} 次
          {data.ownerPlan === 'free'
            ? ' · 由码力生成'
            : data.brandName
            ? ` · ${data.brandName}`
            : ''}
        </p>
      </div>
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center px-4 text-center text-muted-foreground">{children}</div>
}

/** 单文件「扫码直接打开」: 短暂展示后自动跳转文件本体 */
function FileAutoRedirect({ url }: { url: string }) {
  useEffect(() => {
    const t = setTimeout(() => {
      window.location.href = url
    }, 500)
    return () => clearTimeout(t)
  }, [url])
  return (
    <p className="rounded-lg bg-emerald-50 p-2 text-center text-xs text-emerald-700">
      正在打开文件,若未自动打开请点下方按钮
    </p>
  )
}

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'heic', 'avif']
const OFFICE_EXTS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']

function renderContent(d: ShareData, code: string) {
  const c = d.content
  switch (d.type) {
    case 'file': {
      // 多文件列表(新) 或 单文件(旧数据兼容)
      const fc = c as unknown as FileContent | null
      const files = fc?.files?.length
        ? fc.files
        : d.fileUrl
        ? [{ url: d.fileUrl, name: d.fileName || '文件', size: d.fileSize ?? 0 }]
        : []
      if (!files.length) return <p className="py-6 text-center text-sm text-muted-foreground">暂无文件</p>
      const openDirect = !!fc?.openDirect && files.length === 1
      const allowDownload = fc?.allowDownload !== false
      return (
        <div className="space-y-3">
          {openDirect && <FileAutoRedirect url={files[0].url} />}
          {files.length > 1 && (
            <p className="text-xs text-muted-foreground">共 {files.length} 个文件</p>
          )}
          {!allowDownload && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-700">
              该内容仅支持在线预览,未开放下载
            </p>
          )}
          {files.map((f, i) => {
            const ext = (f.name || f.url || '').toLowerCase().split('.').pop() ?? ''
            const isImage = IMAGE_EXTS.includes(ext)
            const isPdf = ext === 'pdf'
            const isOffice = OFFICE_EXTS.includes(ext)
            const isVideo = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg'].includes(ext)
            const isAudio = ['mp3', 'wav', 'm4a', 'aac', 'flac'].includes(ext)
            const previewable = isImage || isPdf || isOffice || isVideo || isAudio
            // Office 在线预览需要可公网访问的绝对地址
            const officeSrc = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
              new URL(f.url, window.location.origin).href,
            )}`
            return (
              <div key={i} className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-start gap-3">
                  <FileText className="h-8 w-8 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium">{f.name}</p>
                    {!!f.size && <p className="text-xs text-muted-foreground">{formatFileSize(f.size)}</p>}
                  </div>
                </div>
                {isImage && <img src={f.url} alt={f.name} loading="lazy" className="w-full rounded-lg" />}
                {isPdf && <iframe src={f.url} title={f.name} className="h-[70vh] w-full rounded-lg border" />}
                {isOffice && (
                  <iframe src={officeSrc} title={f.name} className="h-[70vh] w-full rounded-lg border" />
                )}
                {isVideo && <video src={f.url} controls className="w-full rounded-lg" />}
                {isAudio && <audio src={f.url} controls className="w-full" />}
                {allowDownload ? (
                  <Button asChild className="w-full bg-emerald-600 hover:bg-emerald-700" size={files.length > 1 ? 'sm' : 'default'}>
                    <a href={f.url} download={f.name}>
                      <Download className="mr-2 h-4 w-4" /> 下载
                    </a>
                  </Button>
                ) : previewable ? (
                  <p className="text-center text-[10px] text-muted-foreground">在线预览模式,不支持下载</p>
                ) : (
                  <p className="text-center text-[10px] text-muted-foreground">此格式不支持在线预览</p>
                )}
              </div>
            )
          })}
        </div>
      )
    }

    case 'text':
      return <pre className="whitespace-pre-wrap break-words text-sm">{c?.text}</pre>

    case 'url': {
      const url = c ? buildPayload(c) : ''
      return (
        <div className="space-y-3">
          <p className="break-all text-sm text-muted-foreground">{c?.url}</p>
          <Button asChild className="w-full bg-emerald-600 hover:bg-emerald-700">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" /> 打开链接
            </a>
          </Button>
        </div>
      )
    }

    case 'wifi': {
      const w = c?.wifi
      return (
        <div className="space-y-2">
          <Row icon={<Wifi className="h-4 w-4" />} label="网络" value={w?.ssid} />
          <Row label="密码" value={w?.password || '无密码'} />
          <Row label="加密" value={w?.encryption} />
        </div>
      )
    }

    case 'vcard': {
      const v = c?.vcard
      return (
        <div className="space-y-2">
          <Row icon={<ContactRound className="h-4 w-4" />} label="姓名" value={v?.name} />
          {v?.phone && <Row label="电话" value={v.phone} />}
          {v?.org && <Row label="公司" value={v.org} />}
          {v?.email && <Row label="邮箱" value={v.email} />}
        </div>
      )
    }

    case 'phone': {
      const payload = c ? buildPayload(c) : ''
      return (
        <ActionButton href={payload} icon={<Phone className="h-4 w-4" />} label={c?.phone} action="拨打电话" />
      )
    }

    case 'sms': {
      const payload = c ? buildPayload(c) : ''
      return <ActionButton href={payload} icon={<MessageSquare className="h-4 w-4" />} label={c?.smsNumber} action="发送短信" />
    }

    case 'email': {
      const payload = c ? buildPayload(c) : ''
      return <ActionButton href={payload} icon={<Mail className="h-4 w-4" />} label={c?.emailTo} action="发送邮件" />
    }

    case 'form':
      return (
        <div className="space-y-5">
          <FormFiller def={c as unknown as FormDefinition | null} code={code} aiReady={d.aiReady} />
          <PublicRecords code={code} settings={(c as unknown as FormDefinition | null)?.settings} />
        </div>
      )

    case 'page': {
      const pc = c as unknown as PageContent | null
      return <PageBlocks blocks={pc?.blocks ?? []} pageStyle={pc?.pageStyle} />
    }

    case 'directory': {
      const items = (c as unknown as DirectoryContent | null)?.items ?? []
      if (!items.length) return <p className="py-6 text-center text-sm text-muted-foreground">目录为空</p>
      return (
        <div className="space-y-2">
          {items.map((it, i) => (
            <a
              key={i}
              href={`/share/${it.shareCode}`}
              className="flex items-center justify-between rounded-lg border p-3 transition hover:border-emerald-500 hover:bg-emerald-50/50"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{it.title || it.shareCode}</p>
                {it.note && <p className="truncate text-xs text-muted-foreground">{it.note}</p>}
              </div>
              <span className="ml-2 shrink-0 text-xs text-emerald-600">查看 ›</span>
            </a>
          ))}
        </div>
      )
    }

    case 'image': {
      const images = (c as unknown as ImageContent | null)?.images ?? []
      if (!images.length) return <p className="py-6 text-center text-sm text-muted-foreground">暂无图片</p>
      return (
        <div className="space-y-3">
          {images.map((im, i) => (
            <figure key={i} className="space-y-1">
              <img src={im.url} alt={im.caption || ''} className="w-full rounded-lg" />
              {im.caption && <figcaption className="text-center text-xs text-muted-foreground">{im.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )
    }

    case 'media': {
      const items = (c as unknown as MediaContent | null)?.items ?? []
      if (!items.length) return <p className="py-6 text-center text-sm text-muted-foreground">暂无音视频</p>
      return (
        <div className="space-y-4">
          {items.map((m, i) =>
            m.kind === 'video' ? (
              <video key={i} src={m.url} controls className="w-full rounded-lg" />
            ) : (
              <div key={i} className="space-y-1">
                <p className="text-sm font-medium">{m.name}</p>
                <audio src={m.url} controls className="w-full" />
              </div>
            ),
          )}
        </div>
      )
    }

    case 'wechat': {
      const w = c as unknown as WechatContent | null
      return (
        <div className="space-y-3 text-center">
          <p className="text-4xl">💬</p>
          <p className="font-medium">{w?.name || '微信码'}</p>
          {w?.appId && <p className="break-all text-xs text-muted-foreground">AppID: {w.appId}</p>}
          {w?.path && <p className="break-all text-xs text-muted-foreground">页面: {w.path}</p>}
          <p className="text-xs text-muted-foreground">请在微信中扫码打开{w?.note ? ` · ${w.note}` : ''}</p>
        </div>
      )
    }

    case 'empty':
      return (
        <div className="space-y-2 py-6 text-center">
          <p className="text-4xl">📭</p>
          <p className="font-medium">该二维码尚未启用</p>
          <p className="text-xs text-muted-foreground">内容正在准备中，请稍后再试</p>
        </div>
      )
  }
}

/** 落地页「最近记录」(动态档案): owner 开启 publicRecords 时展示 */
function PublicRecords({ code, settings }: { code: string; settings?: FormDefinition['settings'] }) {
  const [records, setRecords] = useState<{ serial: number | null; createdAt: number; summary: string }[] | null>(null)
  useEffect(() => {
    if (!settings?.publicRecords || settings.publicRecords === 'off') return
    getPublicRecords(code).then(({ records }) => setRecords(records)).catch(() => setRecords([]))
  }, [code, settings?.publicRecords])
  if (!records || records.length === 0) return null
  return (
    <div className="space-y-2 border-t pt-4">
      <p className="text-xs font-medium text-muted-foreground">最近提交</p>
      {records.map((r, i) => (
        <div key={i} className="flex items-baseline gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs">
          <span className="font-mono font-semibold text-emerald-700">#{r.serial ?? '-'}</span>
          <span className="text-muted-foreground">{new Date(r.createdAt * 1000).toLocaleString()}</span>
          {r.summary && <span className="min-w-0 flex-1 truncate">{r.summary}</span>}
        </div>
      ))}
    </div>
  )
}

/** AI 解读: 就页面内容提问 */
function AiAskBox({ code }: { code: string }) {
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)

  const onAsk = async () => {
    if (!q.trim()) return
    setBusy(true)
    setErr('')
    setAnswer('')
    try {
      const { answer: a } = await askAi(code, q.trim())
      setAnswer(a)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '提问失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <button
          type="button"
          className="flex w-full items-center justify-between text-sm font-medium"
          onClick={() => setOpen((v) => !v)}
        >
          <span>🤖 有疑问? 问问 AI</span>
          <span className="text-xs text-muted-foreground">{open ? '收起 ▲' : '展开 ▼'}</span>
        </button>
        {open && (
          <>
            <div className="flex gap-2">
              <Input
                placeholder="例如: 这个页面讲了什么?"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onAsk()}
              />
              <Button size="sm" onClick={onAsk} disabled={busy || !q.trim()} className="bg-emerald-600 hover:bg-emerald-700">
                {busy ? '…' : '问'}
              </Button>
            </div>
            {err && <p className="text-xs text-destructive">{err}</p>}
            {answer && (
              <p className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-sm leading-relaxed">{answer}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Row({ icon, label, value }: { icon?: React.ReactNode; label: string; value?: string | null }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      {icon && <span className="text-muted-foreground">{icon}</span>}
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-all font-medium">{value || '-'}</span>
    </div>
  )
}

function ActionButton({ href, icon, label, action }: { href: string; icon: React.ReactNode; label?: string; action: string }) {
  return (
    <div className="space-y-3">
      <p className="break-all text-sm text-muted-foreground">{label}</p>
      <Button asChild className="w-full bg-emerald-600 hover:bg-emerald-700">
        <a href={href}>
          {icon} <span className="ml-2">{action}</span>
        </a>
      </Button>
    </div>
  )
}

function PageBlocks({ blocks, pageStyle }: { blocks: Block[]; pageStyle?: PageStyle }) {
  if (blocks.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">暂无内容</p>
  }
  // 导航条: 收集 heading 文本作锚点
  const headings = blocks.filter((b) => b.type === 'heading') as Extract<Block, { type: 'heading' }>[]
  return (
    <div
      className="space-y-4 rounded-lg"
      style={{
        backgroundColor: pageStyle?.bgColor || undefined,
        backgroundImage: pageStyle?.bgImage ? `url(${pageStyle.bgImage})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {pageStyle?.showNav && headings.length > 1 && (
        <nav className="sticky top-0 z-10 -mx-1 flex gap-2 overflow-x-auto bg-background/80 px-1 py-2 backdrop-blur">
          {headings.map((h, i) => (
            <a
              key={h.id}
              href={`#blk-${h.id}`}
              className="shrink-0 rounded-full border px-3 py-1 text-xs transition hover:border-emerald-500 hover:text-emerald-600"
            >
              {h.text || `段落${i + 1}`}
            </a>
          ))}
        </nav>
      )}
      {blocks.map((b) => {
        switch (b.type) {
          case 'heading': {
            const lv = b.level ?? 2
            const cls = lv === 1 ? 'text-2xl font-bold' : lv === 3 ? 'text-base font-semibold' : 'text-xl font-bold'
            return <p key={b.id} id={`blk-${b.id}`} className={`${cls} scroll-mt-16`}>{b.text}</p>
          }
          case 'text':
            return <p key={b.id} className="whitespace-pre-wrap break-words text-sm leading-relaxed">{b.text}</p>
          case 'image':
            return (
              <figure key={b.id} className="space-y-1">
                {b.url && <img src={b.url} alt={b.caption || ''} className="w-full rounded-lg" />}
                {b.caption && <figcaption className="text-center text-xs text-muted-foreground">{b.caption}</figcaption>}
              </figure>
            )
          case 'button':
            return (
              <Button key={b.id} asChild className="w-full bg-emerald-600 hover:bg-emerald-700">
                <a href={b.href} target="_blank" rel="noopener noreferrer">{b.label}</a>
              </Button>
            )
          case 'divider':
            return <hr key={b.id} className="border-border" />
        }
      })}
    </div>
  )
}
