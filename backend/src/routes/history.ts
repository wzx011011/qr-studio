import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { ScanHistoryRow } from '../db/schema'
import { generateId } from '../lib/share-code'

const MAX_HISTORY = 200

const upsertSchema = z.object({
  kind: z.enum(['live', 'raw']),
  shareCode: z.string().max(64).optional(),
  title: z.string().max(200).optional(),
  typeLabel: z.string().max(40).optional(),
  text: z.string().max(4000).optional(),
  scanCount: z.number().int().nonnegative().optional(),
  fav: z.boolean().optional(),
})

function toView(r: ScanHistoryRow) {
  return {
    id: r.id,
    kind: r.kind,
    shareCode: r.shareCode,
    title: r.title,
    typeLabel: r.typeLabel,
    text: r.text,
    scanCount: r.scanCount,
    fav: !!r.fav,
    createdAt: r.createdAt,
  }
}

export const historyRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', app.authenticate)

  /** 列出当前用户的扫码历史(新→旧) */
  app.get('/', async (req) => {
    const rows = db
      .prepare('SELECT * FROM scan_history WHERE userId = ? ORDER BY createdAt DESC LIMIT ?')
      .all(req.user.sub, MAX_HISTORY) as unknown as ScanHistoryRow[]
    return { items: rows.map(toView) }
  })

  /** 新增/更新(upsert):按 shareCode(活码)或 text(普通内容)去重,命中则刷新置顶并保留收藏 */
  app.post('/', async (req, reply) => {
    const parsed = upsertSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { kind, shareCode, title, typeLabel, text, scanCount, fav } = parsed.data
    if (!shareCode && !text) {
      return reply.code(400).send({ error: 'shareCode 与 text 至少提供一个' })
    }

    // 同一去重键内,kind 不同的也视为同一条(活码解析成功后补全信息属正常升级)
    const dedupe = shareCode ?? text!
    const existing = (
      shareCode
        ? db
            .prepare('SELECT * FROM scan_history WHERE userId = ? AND shareCode = ?')
            .all(req.user.sub, shareCode)
        : db
            .prepare('SELECT * FROM scan_history WHERE userId = ? AND text = ?')
            .all(req.user.sub, text!)
    ) as unknown as ScanHistoryRow[]
    const row = existing[0]

    if (row) {
      db.prepare(
        `UPDATE scan_history SET kind=?, shareCode=?, title=?, typeLabel=?, text=?, scanCount=?, fav=?, createdAt=unixepoch() WHERE id=?`,
      ).run(
        kind,
        shareCode ?? row.shareCode,
        title ?? row.title,
        typeLabel ?? row.typeLabel,
        text ?? row.text,
        scanCount ?? row.scanCount,
        fav === undefined ? row.fav : fav ? 1 : 0,
        row.id,
      )
      const updated = db
        .prepare('SELECT * FROM scan_history WHERE id = ?')
        .get(row.id) as unknown as ScanHistoryRow
      return { item: toView(updated) }
    }

    const id = generateId()
    db.prepare(
      `INSERT INTO scan_history (id, userId, kind, shareCode, title, typeLabel, text, scanCount, fav) VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(id, req.user.sub, kind, shareCode ?? null, title ?? null, typeLabel ?? null, text ?? null, scanCount ?? 0, fav ? 1 : 0)
    const created = db.prepare('SELECT * FROM scan_history WHERE id = ?').get(id) as unknown as ScanHistoryRow
    return { item: toView(created) }
  })

  /** 收藏/取消(传目标态) */
  app.patch('/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const parsed = z.object({ fav: z.boolean() }).safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    const r = db
      .prepare('UPDATE scan_history SET fav=? WHERE id=? AND userId=?')
      .run(parsed.data.fav ? 1 : 0, id, req.user.sub)
    if (!r.changes) return reply.code(404).send({ error: '记录不存在' })
    return { ok: true }
  })

  /** 删除单条 */
  app.delete('/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const r = db.prepare('DELETE FROM scan_history WHERE id=? AND userId=?').run(id, req.user.sub)
    if (!r.changes) return reply.code(404).send({ error: '记录不存在' })
    return { ok: true }
  })

  /** 清空 */
  app.delete('/', async (req) => {
    db.prepare('DELETE FROM scan_history WHERE userId=?').run(req.user.sub)
    return { ok: true }
  })
}
