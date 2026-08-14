import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId, generateShareCode } from '../lib/share-code'

const ALLOWED_TYPES = ['text', 'url', 'wifi', 'vcard', 'phone', 'sms', 'email', 'file', 'form', 'page'] as const

const createSchema = z.object({
  type: z.enum(ALLOWED_TYPES),
  title: z.string().max(100).optional(),
  content: z.record(z.any()).optional(),
  style: z.record(z.any()).optional(),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileSize: z.number().int().nonnegative().optional(),
})

const batchSchema = z.object({
  type: z.enum(['text', 'url']),
  items: z.array(z.object({
    title: z.string().max(100).optional(),
    content: z.string().min(1).max(2000),
  })).min(1).max(5000),
  style: z.record(z.any()).optional(),
  batchName: z.string().max(100).optional(),
})
const PLAN_BATCH_LIMIT: Record<string, number> = { free: 50, personal: 500, enterprise: 5000 }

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
    batchId: row.batchId,
    serialNo: row.serialNo,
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

  // 批量创建(一物一码): items -> 批量生成活码(带 batchId/serialNo), 按 plan 限流
  app.post('/batch', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = batchSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    const { type, items, style, batchName } = parsed.data

    const user = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.sub) as { plan: string } | undefined
    const plan = user?.plan ?? 'free'
    const limit = PLAN_BATCH_LIMIT[plan] ?? 50
    if (items.length > limit) return reply.code(403).send({ error: `${plan} 版单次批量上限 ${limit} 个，请升级或分批` })

    const styleJson = style ? JSON.stringify(style) : null
    const batchId = generateId()
    const insert = db.prepare(
      `INSERT INTO qr_codes (id, ownerUserId, shareCode, type, title, content, style, batchId, serialNo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    const checkCode = db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?')
    const created: { id: string; shareCode: string; serialNo: number; title: string | null }[] = []

    db.exec('BEGIN')
    try {
      items.forEach((item, i) => {
        let shareCode = generateShareCode()
        while (checkCode.get(shareCode)) shareCode = generateShareCode()
        const newId = generateId()
        const content = type === 'url' ? { type: 'url', url: item.content } : { type: 'text', text: item.content }
        insert.run(newId, req.user.sub, shareCode, type, item.title ?? null, JSON.stringify(content), styleJson, batchId, i + 1)
        created.push({ id: newId, shareCode, serialNo: i + 1, title: item.title ?? null })
      })
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }

    return { batchId, batchName: batchName ?? null, count: created.length, codes: created }
  })

  // 详情(仅属主)
  app.get<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(req.params.id) as unknown as
      | QrCode
      | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    return { code: toView(row) }
  })

  // 统计:近 30 天扫码趋势 + 设备占比(仅属主)
  app.get<{ Params: { id: string } }>('/:id/stats', { onRequest: [app.authenticate] }, async (req, reply) => {
    const owner = db
      .prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string } | undefined
    if (!owner || owner.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })

    const since = Math.floor(Date.now() / 1000) - 30 * 86400
    const daily = db
      .prepare(
        `SELECT date(createdAt, 'unixepoch', 'localtime') AS d, COUNT(*) AS c
         FROM scans WHERE codeId = ? AND createdAt >= ?
         GROUP BY d ORDER BY d`,
      )
      .all(req.params.id, since) as { d: string; c: number }[]

    const uas = db.prepare('SELECT ua FROM scans WHERE codeId = ?').all(req.params.id) as { ua: string | null }[]
    let mobile = 0
    let pc = 0
    for (const { ua } of uas) {
      if (!ua) continue
      if (/Mobile|Android|iPhone|iPod/i.test(ua)) mobile++
      else pc++
    }
    return { total: uas.length, daily, device: { mobile, pc } }
  })

  // 表单记录列表(仅属主)
  app.get<{ Params: { id: string } }>('/:id/records', { onRequest: [app.authenticate] }, async (req, reply) => {
    const owner = db
      .prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string } | undefined
    if (!owner || owner.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    const rows = db
      .prepare('SELECT id, data, ua, createdAt FROM form_records WHERE codeId = ? ORDER BY createdAt DESC')
      .all(req.params.id) as { id: string; data: string; ua: string | null; createdAt: number }[]
    return { records: rows.map((r) => ({ ...r, data: JSON.parse(r.data) })) }
  })

  // 表单记录导出 CSV(仅属主)
  app.get<{ Params: { id: string } }>('/:id/records/export', { onRequest: [app.authenticate] }, async (req, reply) => {
    const code = db
      .prepare('SELECT ownerUserId, content FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string; content: string | null } | undefined
    if (!code || code.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    const fields = code.content ? ((JSON.parse(code.content).fields ?? []) as { id: string; label: string }[]) : []
    const rows = db
      .prepare('SELECT data FROM form_records WHERE codeId = ? ORDER BY createdAt')
      .all(req.params.id) as { data: string }[]
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = fields.map((f) => esc(f.label)).join(',')
    const lines = rows.map((r) => {
      const d = JSON.parse(r.data) as Record<string, unknown>
      return fields.map((f) => esc(d[f.id])).join(',')
    })
    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', `attachment; filename="records-${req.params.id}.csv"`)
    return '\ufeff' + [header, ...lines].join('\n')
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
