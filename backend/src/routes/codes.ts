import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId, generateShareCode } from '../lib/share-code'

const ALLOWED_TYPES = ['text', 'url', 'wifi', 'vcard', 'phone', 'sms', 'email', 'file'] as const

const createSchema = z.object({
  type: z.enum(ALLOWED_TYPES),
  title: z.string().max(100).optional(),
  content: z.record(z.any()).optional(),
  style: z.record(z.any()).optional(),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileSize: z.number().int().nonnegative().optional(),
})

const updateSchema = z.object({
  title: z.string().max(100).optional(),
  content: z.record(z.any()).optional(),
  style: z.record(z.any()).optional(),
  fileUrl: z.string().nullable().optional(),
  fileName: z.string().nullable().optional(),
  fileSize: z.number().int().nonnegative().nullable().optional(),
})

function toView(row: QrCode) {
  return {
    id: row.id,
    type: row.type,
    shareCode: row.shareCode,
    title: row.title,
    content: row.content ? JSON.parse(row.content) : null,
    style: row.style ? JSON.parse(row.style) : null,
    fileUrl: row.fileUrl,
    fileName: row.fileName,
    fileSize: row.fileSize,
    scanCount: row.scanCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export const codesRoutes: FastifyPluginAsync = async (app) => {
  // 列出当前用户的全部码
  app.get('/', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare('SELECT * FROM qr_codes WHERE ownerUserId = ? ORDER BY createdAt DESC')
      .all(req.user.sub) as unknown as QrCode[]
    return { codes: rows.map(toView) }
  })

  // 创建码(shareCode 碰撞则重生成)
  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { type, title, content, style, fileUrl, fileName, fileSize } = parsed.data

    let shareCode = generateShareCode()
    while (db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(shareCode)) {
      shareCode = generateShareCode()
    }

    const id = generateId()
    db.prepare(
      `INSERT INTO qr_codes
        (id, ownerUserId, shareCode, type, title, content, style, fileUrl, fileName, fileSize)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.user.sub,
      shareCode,
      type,
      title ?? null,
      content ? JSON.stringify(content) : null,
      style ? JSON.stringify(style) : null,
      fileUrl ?? null,
      fileName ?? null,
      fileSize ?? null,
    )

    const created = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(id) as unknown as QrCode
    return { code: toView(created) }
  })

  // 详情(仅属主)
  app.get<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(req.params.id) as unknown as
      | QrCode
      | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    return { code: toView(row) }
  })

  // 更新(活码改内容,二维码图案不变)
  app.patch<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const row = db
      .prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string } | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })

    const d = parsed.data
    const sets: string[] = ['updatedAt = ?']
    const vals: (string | number | null)[] = [Math.floor(Date.now() / 1000)]
    if (d.title !== undefined) { sets.push('title = ?'); vals.push(d.title) }
    if (d.content !== undefined) { sets.push('content = ?'); vals.push(JSON.stringify(d.content)) }
    if (d.style !== undefined) { sets.push('style = ?'); vals.push(JSON.stringify(d.style)) }
    if (d.fileUrl !== undefined) { sets.push('fileUrl = ?'); vals.push(d.fileUrl ?? null) }
    if (d.fileName !== undefined) { sets.push('fileName = ?'); vals.push(d.fileName ?? null) }
    if (d.fileSize !== undefined) { sets.push('fileSize = ?'); vals.push(d.fileSize ?? null) }
    vals.push(req.params.id)

    db.prepare(`UPDATE qr_codes SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
    const updated = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(req.params.id) as unknown as QrCode
    return { code: toView(updated) }
  })

  // 删除
  app.delete<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db
      .prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string } | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    db.prepare('DELETE FROM qr_codes WHERE id = ?').run(req.params.id)
    return { ok: true }
  })
}
