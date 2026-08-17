import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate, useLocation } from 'react-router'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { loginSchema, type LoginValues } from '@/lib/schemas'
import { ApiError } from '@/lib/http'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import WxScanLogin from '@/components/WxScanLogin'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'
  const [tab, setTab] = useState('wx')

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (v: LoginValues) => {
    try {
      await login(v.email, v.password)
      toast.success('登录成功')
      navigate(from, { replace: true })
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '登录失败')
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>登录</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="wx">微信扫码</TabsTrigger>
                <TabsTrigger value="email">邮箱(存量)</TabsTrigger>
              </TabsList>
              <TabsContent value="wx" className="mt-4">
                <WxScanLogin
                  onSuccess={() => {
                    toast.success('登录成功')
                    navigate(from, { replace: true })
                  }}
                />
              </TabsContent>
              <TabsContent value="email" className="mt-4">
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">邮箱</Label>
                    <Input id="email" type="email" placeholder="name@example.com" {...register('email')} />
                    {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="password">密码</Label>
                    <Input id="password" type="password" placeholder="至少 8 位" {...register('password')} />
                    {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
                  </div>
                  <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={isSubmitting}>
                    {isSubmitting ? '登录中…' : '登录'}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">邮箱注册已停止,新用户请微信扫码</p>
                </form>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
