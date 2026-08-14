import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import {
  ExternalLink, Download, FileText, Wifi, Phone, Mail, MessageSquare, ContactRound, Lock,
} from 'lucide-react'
import { getShare, recordScan, unlockShare, type ShareData } from '@/api/share'
import { ApiError } from '@/lib/http'
import { formatFileSize } from '@/lib/share'
import { buildPayload } from '@/lib/qr-payload'
import FormFiller from '@/components/FormFiller'
import type { Block, FormDefinition, PageContent } from '@/types/qr'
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

function renderContent(d: ShareData, code: string) {
  const c = d.content
  switch (d.type) {
    case 'file': {
      const ext = (d.fileName || d.fileUrl || '').toLowerCase().split('.').pop() ?? ''
      const isVideo = ['mp4', 'webm', 'mov', 'm4v', 'ogv', 'ogg'].includes(ext)
      const isAudio = ['mp3', 'wav', 'm4a', 'aac', 'flac'].includes(ext)
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <FileText className="h-10 w-10 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <p className="truncate font-medium">{d.fileName || '文件'}</p>
              {d.fileSize != null && <p className="text-xs text-muted-foreground">{formatFileSize(d.fileSize)}</p>}
            </div>
          </div>
          {isVideo && <video src={d.fileUrl || undefined} controls className="w-full rounded-lg" />}
          {isAudio && <audio src={d.fileUrl || undefined} controls className="w-full" />}
          <Button asChild className="w-full bg-emerald-600 hover:bg-emerald-700">
            <a href={d.fileUrl || '#'} download={d.fileName || undefined}>
              <Download className="mr-2 h-4 w-4" /> 下载文件
            </a>
          </Button>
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
      return <FormFiller def={c as unknown as FormDefinition | null} code={code} />

    case 'page': {
      const blocks = (c as unknown as PageContent | null)?.blocks ?? []
      return <PageBlocks blocks={blocks} />
    }
  }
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

function PageBlocks({ blocks }: { blocks: Block[] }) {
  if (blocks.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">暂无内容</p>
  }
  return (
    <div className="space-y-4">
      {blocks.map((b) => {
        switch (b.type) {
          case 'heading': {
            const lv = b.level ?? 2
            const cls = lv === 1 ? 'text-2xl font-bold' : lv === 3 ? 'text-base font-semibold' : 'text-xl font-bold'
            return <p key={b.id} className={cls}>{b.text}</p>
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
