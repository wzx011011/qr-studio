import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'
import type { NotificationRow } from '../db/schema'
import { generateId } from '../lib/share-code'

/** 用户是否开启了某类通知(未设置视为开启) */
function prefAllows(userId: string, kind: string): boolean {
  try {
    const row = db
      .prepare('SELECT notifyScan, notifyRecord FROM users WHERE id = ?')
      .get(userId) as { notifyScan: number; notifyRecord: number } | undefined
    if (!row) return true
    return kind === 'scan' ? row.notifyScan !== 0 : row.notifyRecord !== 0
  } catch {
    return true
  }
}

/** 写入一条通知(尊重用户开关;任何失败静默:通知不得影响主流程) */
export function pushNotification(
  userId: string,
  kind: string,
  title: string,
  body: string | null,
  refId: string | null,
) {
  try {
    if (!prefAllows(userId, kind)) return
    db.prepare('INSERT INTO notifications (id, userId, kind, title, body, refId) VALUES (?, ?, ?, ?, ?, ?)').run(
      generateId(),
      userId,
      kind,
      title,
      body,
      refId,
    )
  } catch {
    /* 通知失败不影响业务 */
  }
}

/** 扫码通知按「码 × 天」聚合:同码当天已有则更新,避免刷屏 */
export function bumpScanNotification(codeId: string) {
  try {
    const row = db
      .prepare('SELECT title, ownerUserId FROM qr_codes WHERE id = ?')
      .get(codeId) as { title: string | null; ownerUserId: string } | undefined
    if (!row) return
    if (!prefAllows(row.ownerUserId, 'scan')) return
    const title = row.title || '未命名活码'
    const dayStart = Math.floor(new Date(new Date().toDateString()).getTime() / 1000)
    const todayCount = (
      db.prepare('SELECT COUNT(*) AS c FROM scans WHERE codeId = ? AND createdAt >= ?').get(codeId, dayStart) as {
        c: number
      }
    ).c
    const existing = db
      .prepare(
        `SELECT id FROM notifications
         WHERE userId = ? AND kind = 'scan' AND refId = ?
           AND date(createdAt, 'unixepoch', 'localtime') = date('now', 'localtime')`,
      )
      .get(row.ownerUserId, codeId) as { id: string } | undefined
    if (existing) {
      db.prepare('UPDATE notifications SET title = ?, body = ?, read = 0 WHERE id = ?').run(
        `「${title}」今日新增扫码`,
        `今日累计扫码 ${todayCount} 次`,
        existing.id,
      )
    } else {
      pushNotification(row.ownerUserId, 'scan', `「${title}」今日新增扫码`, `今日累计扫码 ${todayCount} 次`, codeId)
    }
  } catch {
    /* 忽略 */
  }
}

export const notificationRoutes: FastifyPluginAsync = async (app) => {
  // 通知列表(新→旧,最多 100 条)
  app.get('/', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare('SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 100')
      .all(req.user.sub) as unknown as NotificationRow[]
    return { notifications: rows }
  })

  // 未读数(工作台红点)
  app.get('/unread-count', { onRequest: [app.authenticate] }, async (req) => {
    const r = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE userId = ? AND read = 0').get(req.user.sub) as {
      c: number
    }
    return { count: r.c }
  })

  // 全部已读
  app.post('/read-all', { onRequest: [app.authenticate] }, async (req) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE userId = ?').run(req.user.sub)
    return { ok: true }
  })

  // 提醒偏好(工作台「微信消息提醒」开关)
  app.get('/prefs', { onRequest: [app.authenticate] }, async (req) => {
    const row = db
      .prepare('SELECT notifyScan, notifyRecord FROM users WHERE id = ?')
      .get(req.user.sub) as { notifyScan: number; notifyRecord: number } | undefined
    return { scanNotify: !!row && row.notifyScan !== 0, recordNotify: !!row && row.notifyRecord !== 0 }
  })

  app.patch('/prefs', { onRequest: [app.authenticate] }, async (req, reply) => {
    const { scanNotify, recordNotify } = (req.body ?? {}) as { scanNotify?: boolean; recordNotify?: boolean }
    if (typeof scanNotify !== 'boolean' && typeof recordNotify !== 'boolean') {
      return reply.code(400).send({ error: '参数错误' })
    }
    if (typeof scanNotify === 'boolean') {
      db.prepare('UPDATE users SET notifyScan = ? WHERE id = ?').run(scanNotify ? 1 : 0, req.user.sub)
    }
    if (typeof recordNotify === 'boolean') {
      db.prepare('UPDATE users SET notifyRecord = ? WHERE id = ?').run(recordNotify ? 1 : 0, req.user.sub)
    }
    return { ok: true }
  })
}
