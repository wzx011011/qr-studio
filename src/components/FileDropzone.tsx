import { useRef, useState, type ReactNode } from 'react'
import { UploadCloud } from 'lucide-react'

interface Props {
  onFile: (file: File) => void
  accept?: string
  title?: string
  hint?: string
  icon?: ReactNode
  disabled?: boolean
  className?: string
}

/** 通用文件拖拽 / 点击上传区(从 Decoder 的拖拽逻辑抽出) */
export default function FileDropzone({
  onFile,
  accept = '*/*',
  title = '点击选择或拖拽文件到这里',
  hint,
  icon,
  disabled = false,
  className = '',
}: Props) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <div
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files?.[0]
          if (f) onFile(f)
        }}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
          dragging
            ? 'border-emerald-500 bg-emerald-50'
            : 'border-muted-foreground/25 hover:border-emerald-400 hover:bg-emerald-50/50'
        } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      >
        {icon ?? (
          <UploadCloud className={`h-10 w-10 ${dragging ? 'text-emerald-600' : 'text-muted-foreground'}`} />
        )}
        <div>
          <p className="font-medium">{title}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
    </div>
  )
}
