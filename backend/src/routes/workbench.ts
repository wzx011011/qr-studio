import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'

/** 当前用户可访问的码(owner 或协作者)的 id 集合 */
function myCodeIds(userId: string): string[] {
  const rows = db
    .prepare(
      `SELECT q.id FROM qr_codes q
       WHERE q.ownerUserId = ?
       UNION
       SELECT cc.codeId FROM code_collaborators cc WHERE cc.userId = ?`,
    )
    .all(userId, userId) as { id: string }[]
  return rows.map((r) => r.id)
}

/** 周期任务的当前周期起点(每日=今天0点,每周=本周一0点,本地时区) */
function periodStart(freq: string): number {
  const now = new Date()
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (freq === 'weekly') {
    const dow = (day0.getDay() + 6) % 7 // 周一=0
    day0.setDate(day0.getDate() - dow)
  }
  return Math.floor(day0.getTime() / 1000)
}

/** 从码 content 解析表单字段定义 [{id,label}](非表单码返回 []) */
function fieldsOf(content: string | null): { id: string; label: string }[] {
  if (!content) return []
  try {
    const fields = (JSON.parse(content).fields ?? []) as { id: string; label?: string }[]
    return fields.map((f) => ({ id: f.id, label: f.label || f.id }))
  } catch {
    return []
  }
}

export const workbenchRoutes: FastifyPluginAsync = async (app) => {
  // 工作台 12 宫格计数(一次拉全)
  app.get('/summary', { onRequest: [app.authenticate] }, async (req) => {
    const ids = myCodeIds(req.user.sub)
    const placeholders = ids.length ? ids.map(() => '?').join(',') : "''"
    const codeCount = ids.length
    const unread = (
      db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE userId = ? AND read = 0').get(req.user.sub) as { c: number }
    ).c
    const pending = ids.length
      ? (
          db
            .prepare(
              `SELECT COUNT(*) AS c FROM form_records WHERE codeId IN (${placeholders}) AND status = 'pending'`,
            )
            .get(...ids) as { c: number }
        ).c
      : 0
    const taskCount = ids.length
      ? (
          db
            .prepare(`SELECT COUNT(*) AS c FROM qr_codes WHERE id IN (${placeholders}) AND taskFreq IS NOT NULL`)
            .get(...ids) as { c: number }
        ).c
      : 0
    const subCount = (
      db.prepare('SELECT COUNT(*) AS c FROM subscriptions WHERE userId = ?').get(req.user.sub) as { c: number }
    ).c
    const formCount = ids.length
      ? (
          db.prepare(`SELECT COUNT(*) AS c FROM qr_codes WHERE id IN (${placeholders}) AND type = 'form'`).get(...ids) as {
            c: number
          }
        ).c
      : 0
    return { codeCount, unread, pending, taskCount, subCount, formCount }
  })

  // 当前周期任务:设了频率的码 + 本周期完成次数
  app.get('/tasks', { onRequest: [app.authenticate] }, async (req) => {
    const ids = myCodeIds(req.user.sub)
    if (!ids.length) return { tasks: [] }
    const placeholders = ids.map(() => '?').join(',')
    const codes = db
      .prepare(
        `SELECT id, shareCode, title, type, taskFreq FROM qr_codes
         WHERE id IN (${placeholders}) AND taskFreq IS NOT NULL
         ORDER BY updatedAt DESC`,
      )
      .all(...ids) as { id: string; shareCode: string; title: string | null; type: string; taskFreq: string }[]
    const tasks = codes.map((c) => {
      const start = periodStart(c.taskFreq!)
      const done = (
        db
          .prepare('SELECT COUNT(*) AS c FROM form_records WHERE codeId = ? AND createdAt >= ?')
          .get(c.id, start) as { c: number }
      ).c
      return { ...c, periodStart: start, expected: 1, done, doneLatest: done > 0 }
    })
    return { tasks }
  })

  // 审批列表:待审/已处理的表单记录(跨码,附字段中文名)
  app.get<{ Querystring: { status?: string } }>('/approvals', { onRequest: [app.authenticate] }, async (req) => {
    const ids = myCodeIds(req.user.sub)
    if (!ids.length) return { records: [] }
    const placeholders = ids.map(() => '?').join(',')
    const status = req.query.status === 'approved' || req.query.status === 'rejected' ? req.query.status : 'pending'
    const rows = db
      .prepare(
        `SELECT r.id, r.codeId, r.data, r.status, r.createdAt, q.title AS codeTitle, q.shareCode, q.content AS codeContent
         FROM form_records r JOIN qr_codes q ON q.id = r.codeId
         WHERE r.codeId IN (${placeholders}) AND r.status = ?
         ORDER BY r.createdAt DESC LIMIT 200`,
      )
      .all(...ids, status) as { id: string; codeId: string; data: string; status: string; createdAt: number; codeTitle: string | null; shareCode: string; codeContent: string | null }[]
    return {
      records: rows.map((r) => ({ ...r, data: JSON.parse(r.data), fields: fieldsOf(r.codeContent), codeContent: undefined })),
    }
  })

  // 审批操作:通过/拒绝/重新打开待审
  const approveSchema = z.object({ status: z.enum(['approved', 'rejected', 'pending']) })
  app.patch<{ Params: { rid: string } }>('/approvals/:rid', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = approveSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    const row = db
      .prepare('SELECT codeId FROM form_records WHERE id = ?')
      .get(req.params.rid) as { codeId: string } | undefined
    if (!row || !myCodeIds(req.user.sub).includes(row.codeId)) return reply.code(404).send({ error: '记录不存在' })
    db.prepare('UPDATE form_records SET status = ? WHERE id = ?').run(parsed.data.status, req.params.rid)
    return { ok: true }
  })

  // 我填写的记录:以当前用户身份提交/添加的表单记录(附字段中文名)
  app.get('/filled-records', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare(
        `SELECT r.id, r.data, r.status, r.serial, r.createdAt, q.title AS codeTitle, q.shareCode, q.content AS codeContent
         FROM form_records r JOIN qr_codes q ON q.id = r.codeId
         WHERE r.submitter = ?
         ORDER BY r.createdAt DESC LIMIT 200`,
      )
      .all(req.user.sub) as { id: string; data: string; status: string; createdAt: number; codeTitle: string | null; shareCode: string; codeContent: string | null }[]
    return {
      records: rows.map((r) => ({ ...r, data: JSON.parse(r.data), fields: fieldsOf(r.codeContent), codeContent: undefined })),
    }
  })

  // 表单数据总览:每个表单码的记录数/最近提交(「工作台-表单数据」无 id 直入)
  app.get('/records-overview', { onRequest: [app.authenticate] }, async (req) => {
    const ids = myCodeIds(req.user.sub)
    if (!ids.length) return { codes: [] }
    const placeholders = ids.map(() => '?').join(',')
    const rows = db
      .prepare(
        `SELECT q.id, q.title, q.shareCode, q.content,
                (SELECT COUNT(*) FROM form_records r WHERE r.codeId = q.id) AS count,
                (SELECT MAX(r.createdAt) FROM form_records r WHERE r.codeId = q.id) AS lastAt
         FROM qr_codes q
         WHERE q.id IN (${placeholders}) AND q.type = 'form'
         ORDER BY lastAt IS NULL, lastAt DESC`,
      )
      .all(...ids) as { id: string; title: string | null; shareCode: string; content: string | null; count: number; lastAt: number | null }[]
    return {
      codes: rows.map((r) => ({ id: r.id, title: r.title || '表单', shareCode: r.shareCode, count: r.count, lastAt: r.lastAt, fields: fieldsOf(r.content) })),
    }
  })
}
