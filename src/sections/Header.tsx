import { QrCode } from 'lucide-react'

export default function Header() {
  return (
    <header className="sticky top-0 z-20 border-b bg-white/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <QrCode className="h-5 w-5" />
          </span>
          <span className="text-lg font-bold tracking-tight">码力</span>
          <span className="hidden text-sm text-muted-foreground sm:inline">在线二维码工具</span>
        </div>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <span className="hidden sm:inline">免费 · 无需注册 · 本地生成</span>
        </nav>
      </div>
    </header>
  )
}
