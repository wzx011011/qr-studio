import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import { generateId } from '../lib/share-code'

/** 用户保存的美化样式(草料「样式存账号复用」),上限 50 条 */
const MAX_PRESETS = 50

const createSchema = z.object({
  name: z.string().min(1).max(50),
  style: z.record(z.any()),
})

interface PresetRow {
  id: string
  name: string
  style: string
  createdAt: number
}

function toView(r: PresetRow) {
  let style: unknown = {}
  try {
    style = JSON.parse(r.style)
  } catch {
    style = {}
  }
  return { id: r.id, name: r.name, style, createdAt: r.createdAt }
}

export const stylePresetRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare('SELECT id, name, style, createdAt FROM style_presets WHERE userId = ? ORDER BY createdAt DESC')
      .all(req.user.sub) as unknown as PresetRow[]
    return { presets: rows.map(toView) }
  })

  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '名称或样式参数错误' })
    const { name, style } = parsed.data
    const count = (
      db.prepare('SELECT COUNT(*) AS c FROM style_presets WHERE userId = ?').get(req.user.sub) as { c: number }
    ).c
    if (count >= MAX_PRESETS) return reply.code(400).send({ error: `样式数量已达上限(${MAX_PRESETS})` })
    const id = generateId()
    db.prepare('INSERT INTO style_presets (id, userId, name, style, createdAt) VALUES (?, ?, ?, ?, unixepoch())').run(
      id,
      req.user.sub,
      name,
      JSON.stringify(style),
    )
    const row = db
      .prepare('SELECT id, name, style, createdAt FROM style_presets WHERE id = ?')
      .get(id) as unknown as PresetRow
    return { preset: toView(row) }
  })

  app.delete('/:id', { onRequest: [app.authenticate] }, async (req) => {
    const { id } = req.params as { id: string }
    db.prepare('DELETE FROM style_presets WHERE id = ? AND userId = ?').run(id, req.user.sub)
    return { ok: true }
  })
}
