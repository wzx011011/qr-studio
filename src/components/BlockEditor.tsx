import { useRef, useState } from 'react'
import { Plus, Trash2, ChevronUp, ChevronDown, ImagePlus } from 'lucide-react'
import { toast } from 'sonner'
import type { Block, BlockType } from '@/types/qr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { uploadFile } from '@/api/upload'
import { ApiError } from '@/lib/http'

const BLOCK_TYPES: { value: BlockType; label: string }[] = [
  { value: 'heading', label: '标题' },
  { value: 'text', label: '段落' },
  { value: 'image', label: '图片' },
  { value: 'button', label: '按钮' },
  { value: 'divider', label: '分隔线' },
]

const BLOCK_LABEL: Record<BlockType, string> = {
  heading: '标题', text: '段落', image: '图片', button: '按钮', divider: '分隔线',
}

const genId = () => 'b' + Math.random().toString(36).slice(2, 9)

function createBlock(type: BlockType): Block {
  const id = genId()
  switch (type) {
    case 'heading': return { id, type, text: '', level: 2 }
    case 'text': return { id, type, text: '' }
    case 'image': return { id, type, url: '', caption: '' }
    case 'button': return { id, type, label: '', href: '' }
    case 'divider': return { id, type }
  }
}

type Patch = Partial<{
  text: string
  level: 1 | 2 | 3
  url: string
  caption: string
  label: string
  href: string
}>

export default function BlockEditor({
  value,
  onChange,
}: {
  value: Block[]
  onChange: (blocks: Block[]) => void
}) {
  const add = (type: BlockType) => onChange([...value, createBlock(type)])
  const remove = (id: string) => onChange(value.filter((b) => b.id !== id))
  const patch = (id: string, p: Patch) =>
    onChange(value.map((b) => (b.id === id ? ({ ...b, ...p } as Block) : b)))
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= value.length) return
    const next = [...value]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }

  return (
    <div className="space-y-4">
      {value.length === 0 && (
        <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
          还没有内容区块，从下方添加
        </p>
      )}
      {value.map((b, i) => (
        <BlockCard
          key={b.id}
          block={b}
          index={i}
          total={value.length}
          onPatch={(p) => patch(b.id, p)}
          onRemove={() => remove(b.id)}
          onMove={(dir) => move(i, dir)}
        />
      ))}

      <div className="flex flex-wrap gap-2">
        {BLOCK_TYPES.map((t) => (
          <Button key={t.value} size="sm" variant="outline" onClick={() => add(t.value)}>
            <Plus className="mr-1 h-3.5 w-3.5" /> {t.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

function BlockCard({
  block,
  index,
  total,
  onPatch,
  onRemove,
  onMove,
}: {
  block: Block
  index: number
  total: number
  onPatch: (p: Patch) => void
  onRemove: () => void
  onMove: (dir: -1 | 1) => void
}) {
  const [uploading, setUploading] = useState(false)
  const imgInputRef = useRef<HTMLInputElement | null>(null)

  const onImage = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件')
      return
    }
    try {
      setUploading(true)
      const r = await uploadFile(file)
      onPatch({ url: r.fileUrl })
      toast.success('图片已上传')
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : '上传失败')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{BLOCK_LABEL[block.type]}</span>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onMove(-1)} disabled={index === 0}>
            <ChevronUp className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onMove(1)} disabled={index === total - 1}>
            <ChevronDown className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {block.type === 'heading' && (
        <div className="space-y-2">
          <Input
            value={block.text}
            onChange={(e) => onPatch({ text: e.target.value })}
            placeholder="标题文字"
          />
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">层级</Label>
            <Select value={String(block.level ?? 2)} onValueChange={(v) => onPatch({ level: Number(v) as 1 | 2 | 3 })}>
              <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">H1 大标题</SelectItem>
                <SelectItem value="2">H2 标题</SelectItem>
                <SelectItem value="3">H3 小标题</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {block.type === 'text' && (
        <Textarea
          rows={4}
          value={block.text}
          onChange={(e) => onPatch({ text: e.target.value })}
          placeholder="段落正文（支持换行）"
        />
      )}

      {block.type === 'image' && (
        <div className="space-y-2">
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => { onImage(e.target.files?.[0]); e.target.value = '' }}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={uploading} onClick={() => imgInputRef.current?.click()}>
              <ImagePlus className="mr-1.5 h-4 w-4" />
              {uploading ? '上传中…' : block.url ? '更换图片' : '上传图片'}
            </Button>
            {block.url && <img src={block.url} alt="" className="h-10 w-10 rounded border object-cover" />}
          </div>
          <Input
            value={block.caption ?? ''}
            onChange={(e) => onPatch({ caption: e.target.value })}
            placeholder="图片说明（可选）"
            className="h-8 text-sm"
          />
        </div>
      )}

      {block.type === 'button' && (
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={block.label}
            onChange={(e) => onPatch({ label: e.target.value })}
            placeholder="按钮文字"
          />
          <Input
            value={block.href}
            onChange={(e) => onPatch({ href: e.target.value })}
            placeholder="链接（https:// 或 tel:）"
          />
        </div>
      )}

      {block.type === 'divider' && (
        <p className="py-1 text-center text-xs text-muted-foreground">——— 分隔线 ———</p>
      )}
    </div>
  )
}
