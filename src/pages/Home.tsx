import { QrCode, ScanLine } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import Header from '@/sections/Header'
import Generator from '@/sections/Generator'
import Decoder from '@/sections/Decoder'
import Features from '@/sections/Features'
import Footer from '@/sections/Footer'
import '../App.css'

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-emerald-50/80 via-slate-50 to-white">
      <Header />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-8 pt-10 text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            免费在线<span className="text-emerald-600">二维码</span>生成与识别
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
            支持文本、网址、WiFi、名片等七种类型，可美化样式、嵌入 Logo，
            高清下载 PNG / SVG，所有处理均在本地完成。
          </p>
        </section>

        {/* 主功能区 */}
        <section className="mx-auto max-w-6xl px-4 pb-12">
          <Tabs defaultValue="generate" className="space-y-6">
            <TabsList className="mx-auto grid w-full max-w-md grid-cols-2">
              <TabsTrigger value="generate" className="gap-1.5">
                <QrCode className="h-4 w-4" /> 生成二维码
              </TabsTrigger>
              <TabsTrigger value="decode" className="gap-1.5">
                <ScanLine className="h-4 w-4" /> 识别二维码
              </TabsTrigger>
            </TabsList>
            <TabsContent value="generate">
              <Generator />
            </TabsContent>
            <TabsContent value="decode">
              <Decoder />
            </TabsContent>
          </Tabs>
        </section>

        <Features />
      </main>

      <Footer />
    </div>
  )
}
