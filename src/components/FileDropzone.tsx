import { useRef, useState, type ReactNode } from 'react'
import { UploadCloud } from 'lucide-react'

interface Props {
  onFile: (file: File) => void
  /** 多选: onFiles 回调全部文件(onFile 不再触发) */
  onFiles?: (files: File[]) => void
  multiple?: boolean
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
  onFiles,
  multiple = false,
  accept = '*/*',
  title = '点击选择或拖拽文件到这里',
  hint,
  icon,
  disabled = false,
  className = '',
}: Props) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const emit = (list: FileList | File[]) => {
    const arr = Array.from(list as ArrayLike<File>)
    if (!arr.length) return
    if (multiple && onFiles) onFiles(arr)
    else onFile(arr[0])
  }

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          emit(e.target.files ?? [])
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
          emit(e.dataTransfer.files)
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
