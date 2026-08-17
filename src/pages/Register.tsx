import { useNavigate, useLocation, Link } from 'react-router'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import WxScanLogin from '@/components/WxScanLogin'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'

/** 注册: 仅微信扫码(扫码即注册, 与小程序同一账号) */
export default function Register() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>注册</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <WxScanLogin
              onSuccess={() => {
                toast.success('注册成功')
                navigate(from, { replace: true })
              }}
            />
            <p className="text-center text-xs text-muted-foreground">
              已有邮箱账号?{' '}
              <Link to="/login" className="text-emerald-600 hover:underline">
                去登录
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
