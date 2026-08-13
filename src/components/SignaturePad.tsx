import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** 手写签名板:Pointer 事件统一处理鼠标/触摸,输出 PNG dataURL */
export default function SignaturePad({
  onChange,
}: {
  onChange: (v: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = '#1a1a2e'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
  }, [])

  const pos = (e: React.PointerEvent) => {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) }
  }
  const down = (e: React.PointerEvent) => {
    drawing.current = true
    last.current = pos(e)
    e.preventDefault()
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const c = canvasRef.current!
    const ctx = c.getContext('2d')!
    const p = pos(e)
    if (last.current) {
      ctx.beginPath()
      ctx.moveTo(last.current.x, last.current.y)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()
    }
    last.current = p
  }
  const up = () => {
    if (drawing.current) {
      drawing.current = false
      last.current = null
      onChange(canvasRef.current!.toDataURL('image/png'))
    }
  }
  const clear = () => {
    const c = canvasRef.current!
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    onChange('')
  }

  return (
    <div className="space-y-1">
      <canvas
        ref={canvasRef}
        width={320}
        height={150}
        className="w-full rounded-md border touch-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      />
      <Button type="button" size="sm" variant="ghost" onClick={clear}>
        清空重签
      </Button>
    </div>
  )
}
