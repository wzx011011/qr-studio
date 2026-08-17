import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { createWebLoginTicket, pollWebLoginTicket } from '@/api/auth'
import { useAuth } from '@/context/AuthContext'
import { ApiError } from '@/lib/http'
import { Button } from '@/components/ui/button'

/**
 * 微信扫码登录/注册: 显示小程序码 → 手机微信扫码在小程序确认 → 轮询登录。
 * 新用户扫码即注册(openid 建号), 与小程序端同一账号。
 */
export default function WxScanLogin({ onSuccess }: { onSuccess: () => void }) {
  const { loginWithToken } = useAuth()
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')
  const [expired, setExpired] = useState(false)
  const ticketRef = useRef('')
  const timerRef = useRef<number | null>(null)

  const start = () => {
    setErr('')
    setExpired(false)
    if (timerRef.current) window.clearInterval(timerRef.current)
    createWebLoginTicket()
      .then(({ ticket, qrDataUrl }) => {
        ticketRef.current = ticket
        setQr(qrDataUrl)
        timerRef.current = window.setInterval(async () => {
          try {
            const r = await pollWebLoginTicket(ticket)
            if (r.status === 'ok') {
              if (timerRef.current) window.clearInterval(timerRef.current)
              loginWithToken(r.user, r.token)
              onSuccess()
            }
          } catch (e) {
            if (e instanceof ApiError && e.status === 410) {
              if (timerRef.current) window.clearInterval(timerRef.current)
              setExpired(true)
            }
          }
        }, 2000)
      })
      .catch((e) => setErr(e instanceof ApiError ? e.message : '生成二维码失败'))
  }

  useEffect(() => {
    start()
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex flex-col items-center gap-3">
      {err && <p className="text-sm text-destructive">{err}</p>}
      {!err && qr && (
        <div className="relative rounded-xl border bg-white p-3">
          <img src={qr} alt="微信扫码登录" className="h-52 w-52" />
          {expired && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-black/60 text-white">
              <p className="text-sm">二维码已过期</p>
              <Button size="sm" variant="outline" onClick={start}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" /> 刷新
              </Button>
            </div>
          )}
        </div>
      )}
      <p className="text-center text-xs text-muted-foreground">
        微信扫码 → 小程序确认 → 自动登录<br />
        新用户扫码即注册, 与小程序共用同一账号
      </p>
    </div>
  )
}
