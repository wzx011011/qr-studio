import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { updateProfile } from '@/api/auth'
import { ApiError } from '@/lib/http'
import Header from '@/sections/Header'
import Footer from '@/sections/Footer'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'

export default function Settings() {
  const { user } = useAuth()
  const [brandName, setBrandName] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setBrandName(user?.brandName ?? '')
  }, [user?.brandName])

  const onSave = async () => {
    setSaving(true)
    try {
      await updateProfile(brandName.trim() || null)
      toast.success('品牌设置已保存')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const isFree = !user || user.plan === 'free'

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-bold">设置</h1>
          <p className="mt-1 text-sm text-muted-foreground">账号与白标品牌配置</p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">账号</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">昵称</span>
              <span className="font-medium">{user?.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">邮箱</span>
              <span className="font-medium">{user?.email}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">当前版本</span>
              <Badge className={isFree ? '' : 'bg-emerald-600'}>
                {isFree ? '免费版' : user!.plan === 'enterprise' ? '企业版' : '个人版'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">白标 · 自定义品牌</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>品牌名(扫码落地页底部显示)</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="如: 星野物语工作室"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  maxLength={30}
                />
                <Button onClick={onSave} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
                  <Save className="mr-1 h-4 w-4" />{saving ? '保存中…' : '保存'}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                付费版专属: 设置后落地页底部「由码力生成」将替换为您的品牌名; 清空则完全隐藏。
              </p>
            </div>
            {isFree && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700">
                当前为免费版: 落地页将展示「由码力生成」。自定义品牌为付费功能。
              </p>
            )}
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
