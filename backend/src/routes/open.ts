import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId, generateShareCode } from '../lib/share-code'

/**
 * 开放 API: 第三方通过 X-API-Key 调用(生码/列表/统计)。
 * 鉴权方式与 JWT 不同,单独解析 apiKey → 挂到 req.user.sub 复用现有属主逻辑。
 */

const ALLOWED_TYPES = ['text', 'url', 'wifi', 'vcard', 'phone', 'sms', 'email', 'file', 'form', 'page'] as const

const createSchema = z.object({
  type: z.enum(ALLOWED_TYPES),
  title: z.string().max(100).optional(),
  content: z.record(z.any()).optional(),
  style: z.record(z.any()).optional(),
  webhookUrl: z.string().url().max(500).optional(),
})

async function authApiKey(req: FastifyRequest, reply: import('fastify').FastifyReply) {
  const key = req.headers['x-api-key']
  if (!key || typeof key !== 'string') {
    return reply.code(401).send({ error: '缺少 X-API-Key 请求头' })
  }
  const user = db.prepare('SELECT id, plan FROM users WHERE apiKey = ?').get(key) as
    | { id: string; plan: string }
    | undefined
  if (!user) return reply.code(401).send({ error: 'API Key 无效' })
  ;(req as FastifyRequest & { user: { sub: string; plan: string } }).user = { sub: user.id, plan: user.plan }
}

export const openRoutes: FastifyPluginAsync = async (app) => {
  // 生码(活码)
  app.post('/codes', { preHandler: [authApiKey] }, async (req, reply) => {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    const { type, title, content, style, webhookUrl } = parsed.data
    const uid = (req as FastifyRequest & { user: { sub: string } }).user.sub

    let shareCode = generateShareCode()
    while (db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(shareCode)) {
      shareCode = generateShareCode()
    }
    const id = generateId()
    db.prepare(
      `INSERT INTO qr_codes (id, ownerUserId, shareCode, type, title, content, style, webhookUrl)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      uid,
      shareCode,
      type,
      title ?? null,
      content ? JSON.stringify(content) : null,
      style ? JSON.stringify(style) : null,
      webhookUrl ?? null,
    )
    return {
      code: { id, shareCode, sharePath: `/share/${shareCode}`, type, title: title ?? null },
    }
  })

  // 列码
  app.get('/codes', { preHandler: [authApiKey] }, async (req) => {
    const uid = (req as FastifyRequest & { user: { sub: string } }).user.sub
    const rows = db
      .prepare(
        'SELECT id, shareCode, type, title, scanCount, createdAt FROM qr_codes WHERE ownerUserId = ? ORDER BY createdAt DESC LIMIT 200',
      )
      .all(uid) as unknown as {
      id: string
      shareCode: string
      type: string
      title: string | null
      scanCount: number
      createdAt: number
    }[]
    return { codes: rows.map((r) => ({ ...r, sharePath: `/share/${r.shareCode}` })) }
  })

  // 单码统计
  app.get<{ Params: { id: string } }>('/codes/:id/stats', { preHandler: [authApiKey] }, async (req, reply) => {
    const uid = (req as FastifyRequest & { user: { sub: string } }).user.sub
    const row = db.prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?').get(req.params.id) as
      | { ownerUserId: string }
      | undefined
    if (!row || row.ownerUserId !== uid) return reply.code(404).send({ error: '不存在' })
    const total = db.prepare('SELECT COUNT(*) AS c FROM scans WHERE codeId = ?').get(req.params.id) as { c: number }
    const qr = db.prepare('SELECT scanCount FROM qr_codes WHERE id = ?').get(req.params.id) as { scanCount: number }
    return { total: total.c, scanCount: qr.scanCount }
  })
}
