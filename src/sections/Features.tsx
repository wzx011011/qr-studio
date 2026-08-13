import { Palette, ShieldCheck, ScanSearch, Layers } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

const FEATURES = [
  {
    icon: Layers,
    title: '多类型内容',
    desc: '文本、网址、WiFi、名片、电话、短信、邮箱，七种常用类型一键生成。',
  },
  {
    icon: Palette,
    title: '个性化美化',
    desc: '自定义颜色、码点样式、定位格形状、尺寸与边距，打造专属风格。',
  },
  {
    icon: ScanSearch,
    title: '二维码识别',
    desc: '上传图片或粘贴截图，本地解码识别二维码内容，可一键复制。',
  },
  {
    icon: ShieldCheck,
    title: '隐私安全',
    desc: '所有生成与识别均在浏览器本地完成，内容不上传任何服务器。',
  },
]

export default function Features() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-16">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => (
          <Card key={f.title} className="border-none bg-white/70 shadow-sm">
            <CardContent className="space-y-2 p-5">
              <f.icon className="h-6 w-6 text-emerald-600" />
              <h3 className="font-semibold">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  )
}
