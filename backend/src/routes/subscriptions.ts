import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'

interface SubbedCode {
  id: string
  shareCode: string
  type: string
  title: string | null
  scanCount: number
  taskFreq: string | null
  addedAt: number
}

/** 查询已订阅的码(按订阅时间倒序) */
function listSubs(userId: string): SubbedCode[] {
  return db
    .prepare(
      `SELECT q.id, q.shareCode, q.type, q.title, q.scanCount, q.taskFreq, s.addedAt
       FROM subscriptions s JOIN qr_codes q ON q.id = s.codeId
       WHERE s.userId = ?
       ORDER BY s.addedAt DESC`,
    )
    .all(userId) as unknown as SubbedCode[]
}

/** 通过 codeId 或 shareCode 定位码(订阅公开码也可,如扫码后订阅他人活码) */
function findCode(codeId?: string, shareCode?: string): { id: string } | undefined {
  if (codeId) return db.prepare('SELECT id FROM qr_codes WHERE id = ?').get(codeId) as { id: string } | undefined
  if (shareCode) return db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(shareCode) as { id: string } | undefined
  return undefined
}

export const subscriptionRoutes: FastifyPluginAsync = async (app) => {
  // 我订阅的码列表
  app.get('/', { onRequest: [app.authenticate] }, async (req) => {
    return { codes: listSubs(req.user.sub) }
  })

  // 已订阅 codeId 集合(快速判断星标态)
  app.get('/ids', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare('SELECT codeId FROM subscriptions WHERE userId = ?')
      .all(req.user.sub) as { codeId: string }[]
    return { ids: rows.map((r) => r.codeId) }
  })

  // 订阅(body: codeId 或 shareCode)
  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const { codeId, shareCode } = (req.body ?? {}) as { codeId?: string; shareCode?: string }
    const code = findCode(codeId, shareCode)
    if (!code) return reply.code(404).send({ error: '码不存在或已删除' })
    db.prepare('INSERT OR IGNORE INTO subscriptions (userId, codeId) VALUES (?, ?)').run(req.user.sub, code.id)
    return { ok: true }
  })

  // 取消订阅
  app.delete<{ Params: { codeId: string } }>('/:codeId', { onRequest: [app.authenticate] }, async (req) => {
    db.prepare('DELETE FROM subscriptions WHERE userId = ? AND codeId = ?').run(req.user.sub, req.params.codeId)
    return { ok: true }
  })
}
