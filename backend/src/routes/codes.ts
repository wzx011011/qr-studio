import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import jsQR from 'jsqr'
import { Jimp } from 'jimp'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId, generateShareCode } from '../lib/share-code'

const ALLOWED_TYPES = ['text', 'url', 'wifi', 'vcard', 'phone', 'sms', 'email', 'file', 'form', 'page', 'directory', 'image', 'media', 'empty', 'wechat'] as const

const createSchema = z.object({
  type: z.enum(ALLOWED_TYPES),
  title: z.string().max(100).optional(),
  content: z.record(z.any()).optional(),
  style: z.record(z.any()).optional(),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileSize: z.number().int().nonnegative().optional(),
  accessPass: z.string().max(64).nullable().optional(),
  expireAt: z.number().int().positive().nullable().optional(),
  scanLimit: z.number().int().positive().nullable().optional(),
  webhookUrl: z.string().url().max(500).nullable().optional(),
  taskFreq: z.enum(['daily', 'weekly']).nullable().optional(),
  folder: z.string().max(50).nullable().optional(),
})

const batchSchema = z.object({
  type: z.enum(['text', 'url', 'empty']),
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
  accessPass: z.string().max(64).nullable().optional(),
  expireAt: z.number().int().positive().nullable().optional(),
  scanLimit: z.number().int().positive().nullable().optional(),
  webhookUrl: z.string().url().max(500).nullable().optional(),
  taskFreq: z.enum(['daily', 'weekly']).nullable().optional(),
  folder: z.string().max(50).nullable().optional(),
  pinned: z.number().int().min(0).max(1).optional(),
  note: z.string().max(200).nullable().optional(),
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
    hasPass: !!row.accessPass,
    expireAt: row.expireAt,
    scanLimit: row.scanLimit,
    webhookUrl: row.webhookUrl,
    taskFreq: row.taskFreq ?? null,
    folder: row.folder ?? null,
    pinned: row.pinned ?? 0,
    note: row.note ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/** 操作日志(fire-and-forget,失败不影响业务) */
function logOp(userId: string, action: string, target?: string, detail?: string) {
  try {
    db.prepare('INSERT INTO op_logs (id, userId, action, target, detail) VALUES (?, ?, ?, ?, ?)').run(
      generateId(), userId, action, target ?? null, detail ?? null,
    )
    // 日志表只留最近 500 条/人
    db.prepare(
      `DELETE FROM op_logs WHERE userId = ? AND id NOT IN (
         SELECT id FROM op_logs WHERE userId = ? ORDER BY createdAt DESC LIMIT 500)`,
    ).run(userId, userId)
  } catch {
    /* ignore */
  }
}

export const codesRoutes: FastifyPluginAsync = async (app) => {
  // 属主或协作者可访问(返回 null=无权); DELETE 仍仅属主
  function accessInfo(codeId: string, userId: string): { isOwner: boolean } | null {
    const row = db.prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?').get(codeId) as
      | { ownerUserId: string }
      | undefined
    if (!row) return null
    if (row.ownerUserId === userId) return { isOwner: true }
    const collab = db.prepare('SELECT 1 AS ok FROM code_collaborators WHERE codeId = ? AND userId = ?').get(codeId, userId)
    return collab ? { isOwner: false } : null
  }

  // 列出当前用户的码(含与 collaborator 的共享码): 支持搜索/筛选/排序/分页
  app.get('/', { onRequest: [app.authenticate] }, async (req) => {
    const { q, type, folder, batch, sort, page, pageSize, trash } = (req.query ?? {}) as {
      q?: string; type?: string; folder?: string; batch?: string; sort?: string; page?: string; pageSize?: string; trash?: string
    }
    const where: string[] = ['(q.ownerUserId = @uid OR cc.userId = @uid)']
    // 回收站: trash=1 只看已删, 否则只看正常
    where.push(trash ? 'q.deletedAt IS NOT NULL' : 'q.deletedAt IS NULL')
    const params: Record<string, string | number> = { uid: req.user.sub }
    if (q && q.trim()) {
      where.push('(q.title LIKE @q OR q.type LIKE @q OR q.shareCode LIKE @q)')
      params.q = `%${q.trim()}%`
    }
    if (type) { where.push('q.type = @type'); params.type = type }
    if (folder) { where.push('q.folder = @folder'); params.folder = folder }
    if (batch) { where.push('q.batchId = @batch'); params.batch = batch }
    const orderBy =
      sort === 'scans' ? 'q.scanCount DESC, q.createdAt DESC'
      : sort === 'scans_asc' ? 'q.scanCount ASC'
      : sort === 'title' ? 'q.title COLLATE NOCASE ASC'
      : sort === 'oldest' ? 'q.createdAt ASC'
      : 'q.pinned DESC, q.createdAt DESC'
    const size = Math.min(Math.max(Number(pageSize) || 50, 1), 200)
    const cur = Math.max(Number(page) || 1, 1)
    const base = `FROM qr_codes q LEFT JOIN code_collaborators cc ON cc.codeId = q.id WHERE ${where.join(' AND ')}`
    const total = (db.prepare(`SELECT COUNT(DISTINCT q.id) AS c ${base}`).get(params) as { c: number }).c
    const rows = db
      .prepare(
        `SELECT q.*, CASE WHEN q.ownerUserId = @uid THEN 1 ELSE 0 END AS isOwner ${base}
         GROUP BY q.id ORDER BY ${orderBy} LIMIT @limit OFFSET @offset`,
      )
      .all({ ...params, limit: size, offset: (cur - 1) * size }) as unknown as (QrCode & { isOwner: number })[]
    return { codes: rows.map((r) => ({ ...toView(r), isOwner: r.isOwner === 1 })), total, page: cur, pageSize: size }
  })

  // 批量操作: 移动分区 / 删除(删除仅属主的码)
  app.post('/batch-ops', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = z
      .object({
        ids: z.array(z.string().min(1)).min(1).max(500),
        action: z.enum(['move', 'delete']),
        folder: z.string().max(50).nullable().optional(),
      })
      .safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    const { ids, action, folder } = parsed.data
    let affected = 0
    db.exec('BEGIN')
    try {
      for (const id of ids) {
        const row = db.prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?').get(id) as unknown as
          | { ownerUserId: string }
          | undefined
        if (!row) continue
        if (action === 'delete') {
          if (row.ownerUserId !== req.user.sub) continue
          db.prepare('UPDATE qr_codes SET deletedAt = ?, updatedAt = ? WHERE id = ?').run(
            Math.floor(Date.now() / 1000),
            Math.floor(Date.now() / 1000),
            id,
          )
        } else {
          if (row.ownerUserId !== req.user.sub && !accessInfo(id, req.user.sub)) continue
          db.prepare('UPDATE qr_codes SET folder = ? WHERE id = ?').run(folder ?? null, id)
        }
        affected++
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return { ok: true, affected }
  })

  // 创建码(shareCode 碰撞则重生成)
  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { type, title, content, style, fileUrl, fileName, fileSize, accessPass, expireAt, scanLimit, webhookUrl, taskFreq, folder } = parsed.data

    let shareCode = generateShareCode()
    while (db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(shareCode)) {
      shareCode = generateShareCode()
    }

    const id = generateId()
    db.prepare(
      `INSERT INTO qr_codes
        (id, ownerUserId, shareCode, type, title, content, style, fileUrl, fileName, fileSize,
         accessPass, expireAt, scanLimit, webhookUrl, taskFreq, folder)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      accessPass ?? null,
      expireAt ?? null,
      scanLimit ?? null,
      webhookUrl ?? null,
      taskFreq ?? null,
      folder ?? null,
    )

    const created = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(id) as unknown as QrCode
    logOp(req.user.sub, 'create', id, title ?? undefined)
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
        const content =
          type === 'url' ? { type: 'url', url: item.content }
          : type === 'empty' ? { type: 'empty' }
          : { type: 'text', text: item.content }
        insert.run(newId, req.user.sub, shareCode, type, item.title ?? null, JSON.stringify(content), styleJson, batchId, i + 1)
        created.push({ id: newId, shareCode, serialNo: i + 1, title: item.title ?? null })
      })
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }

    logOp(req.user.sub, 'create', batchId, `批量生成 ${created.length} 个`)
    return { batchId, batchName: batchName ?? null, count: created.length, codes: created }  })

  // 详情(属主或协作者)
  app.get<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(req.params.id) as unknown as
      | QrCode
      | undefined
    if (!row || !accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    return { code: toView(row) }
  })

  // 统计:自定义区间扫码趋势 + 设备占比 + 地域 + 去重人数 + 最近明细(属主或协作者)
  app.get<{ Params: { id: string } }>('/:id/stats', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })

    const { from, to } = (req.query ?? {}) as { from?: string; to?: string }
    let toTs = to ? Math.floor(new Date(`${to}T23:59:59`).getTime() / 1000) : Math.floor(Date.now() / 1000)
    let fromTs = from ? Math.floor(new Date(`${from}T00:00:00`).getTime() / 1000) : toTs - 30 * 86400
    // 免费版仅可导出最近 180 天(对标草料)
    const me = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.sub) as { plan: string } | undefined
    if ((me?.plan ?? 'free') === 'free') {
      const floorTs = Math.floor(Date.now() / 1000) - 180 * 86400
      if (fromTs < floorTs) fromTs = floorTs
      if (toTs < fromTs) toTs = fromTs
    }
    const range = 'codeId = ? AND createdAt >= ? AND createdAt <= ?'

    const daily = db
      .prepare(
        `SELECT date(createdAt, 'unixepoch', 'localtime') AS d, COUNT(*) AS c
         FROM scans WHERE ${range}
         GROUP BY d ORDER BY d`,
      )
      .all(req.params.id, fromTs, toTs) as { d: string; c: number }[]

    const uas = db
      .prepare(`SELECT ua FROM scans WHERE ${range}`)
      .all(req.params.id, fromTs, toTs) as { ua: string | null }[]
    let mobile = 0
    let pc = 0
    for (const { ua } of uas) {
      if (!ua) continue
      if (/Mobile|Android|iPhone|iPod/i.test(ua)) mobile++
      else pc++
    }
    // 去重人数(按 IP 近似, 与总次数分开口径)
    const uniq = db
      .prepare(`SELECT COUNT(DISTINCT ip) AS c FROM scans WHERE ${range} AND ip IS NOT NULL`)
      .get(req.params.id, fromTs, toTs) as { c: number }
    const cities = db
      .prepare(
        `SELECT city, COUNT(*) AS c FROM scans
         WHERE codeId = ? AND city IS NOT NULL AND city != '' AND createdAt >= ? AND createdAt <= ?
         GROUP BY city ORDER BY c DESC LIMIT 10`,
      )
      .all(req.params.id, fromTs, toTs) as { city: string; c: number }[]
    // 最近 100 条明细(时间/城市/设备)
    const details = db
      .prepare(
        `SELECT createdAt, city, ua FROM scans WHERE ${range} ORDER BY createdAt DESC LIMIT 100`,
      )
      .all(req.params.id, fromTs, toTs) as { createdAt: number; city: string | null; ua: string | null }[]
    return {
      total: uas.length,
      uniqueVisitors: uniq.c,
      from: fromTs,
      to: toTs,
      daily,
      device: { mobile, pc },
      cities,
      details: details.map((d) => ({
        at: d.createdAt,
        city: d.city,
        device: d.ua ? (/Mobile|Android|iPhone|iPod/i.test(d.ua) ? '手机' : '电脑') : '未知',
      })),
    }
  })

  // 扫码明细导出 CSV(自定义区间)
  app.get<{ Params: { id: string } }>('/:id/scans/export', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const { from, to } = (req.query ?? {}) as { from?: string; to?: string }
    let toTs = to ? Math.floor(new Date(`${to}T23:59:59`).getTime() / 1000) : Math.floor(Date.now() / 1000)
    let fromTs = from ? Math.floor(new Date(`${from}T00:00:00`).getTime() / 1000) : toTs - 30 * 86400
    // 免费版仅可导出最近 180 天(对标草料)
    const me = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.sub) as { plan: string } | undefined
    if ((me?.plan ?? 'free') === 'free') {
      const floorTs = Math.floor(Date.now() / 1000) - 180 * 86400
      if (fromTs < floorTs) fromTs = floorTs
      if (toTs < fromTs) toTs = fromTs
    }
    const rows = db
      .prepare(
        `SELECT createdAt, ip, city, ua FROM scans
         WHERE codeId = ? AND createdAt >= ? AND createdAt <= ? ORDER BY createdAt DESC`,
      )
      .all(req.params.id, fromTs, toTs) as { createdAt: number; ip: string | null; city: string | null; ua: string | null }[]
    logOp(req.user.sub, 'export-scans', req.params.id)
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = rows.map((r) =>
      [
        new Date(r.createdAt * 1000).toLocaleString('zh-CN', { hour12: false }),
        r.city ?? '',
        r.ua ? (/Mobile|Android|iPhone|iPod/i.test(r.ua) ? '手机' : '电脑') : '',
        r.ua ?? '',
      ].map(esc).join(','),
    )
    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', `attachment; filename="scans-${req.params.id}.csv"`)
    return '\ufeff' + ['时间,城市,设备,UA', ...lines].join('\n')
  })

  // 表单记录列表(属主或协作者)
  app.get<{ Params: { id: string } }>('/:id/records', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const rows = db
      .prepare('SELECT id, data, ua, status, submitter, serial, redeemed, createdAt FROM form_records WHERE codeId = ? ORDER BY createdAt DESC')
      .all(req.params.id) as { id: string; data: string; ua: string | null; status: string; submitter: string | null; serial: number | null; redeemed: number; createdAt: number }[]
    return { records: rows.map((r) => ({ ...r, data: JSON.parse(r.data) })) }
  })

  // 表单记录审批(属主或协作者): approved | rejected | pending
  const recordStatusSchema = z.object({ status: z.enum(['approved', 'rejected', 'pending']) })
  app.patch<{ Params: { id: string; rid: string } }>('/:id/records/:rid', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const parsed = recordStatusSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    const r = db
      .prepare('UPDATE form_records SET status = ? WHERE id = ? AND codeId = ?').run(
        parsed.data.status,
        req.params.rid,
        req.params.id,
      )
    return { ok: true, changes: r.changes }
  })

  // 凭证核销(属主或协作者): redeemed 0→1, 返回该记录摘要
  app.post<{ Params: { id: string; rid: string } }>('/:id/records/:rid/redeem', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const row = db
      .prepare('SELECT redeemed, serial FROM form_records WHERE id = ? AND codeId = ?')
      .get(req.params.rid, req.params.id) as { redeemed: number; serial: number | null } | undefined
    if (!row) return reply.code(404).send({ error: '记录不存在' })
    if (row.redeemed) return reply.code(409).send({ error: `凭证 #${row.serial ?? ''} 已核销过` })
    db.prepare('UPDATE form_records SET redeemed = 1 WHERE id = ?').run(req.params.rid)
    return { ok: true, serial: row.serial }
  })

  // 批量添加记录(小程序): 逐条入库,状态=待审,submitter=当前用户
  const batchRecordsSchema = z.object({
    items: z.array(z.record(z.any())).min(1).max(500),
  })
  app.post<{ Params: { id: string } }>('/:id/records/batch', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const parsed = batchRecordsSchema.safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })

    const insert = db.prepare(
      `INSERT INTO form_records (id, codeId, data, ua, status, submitter, serial) VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
    )
    db.exec('BEGIN')
    try {
      const base =
        (db.prepare('SELECT COUNT(*) AS c FROM form_records WHERE codeId = ?').get(req.params.id) as { c: number }).c
      const serials: number[] = []
      parsed.data.items.forEach((item, i) => {
        const serial = base + i + 1
        insert.run(generateId(), req.params.id, JSON.stringify(item), null, req.user.sub, serial)
        serials.push(serial)
      })
      db.exec('COMMIT')
      return { ok: true, count: parsed.data.items.length, serials }
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  })

  // 表单记录导出 CSV(属主或协作者)
  app.get<{ Params: { id: string } }>('/:id/records/export', { onRequest: [app.authenticate] }, async (req, reply) => {
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })
    const code = db
      .prepare('SELECT content FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { content: string | null } | undefined
    if (!code) return reply.code(404).send({ error: '不存在' })
    const fields = code.content
      ? ((JSON.parse(code.content).fields ?? []) as { id: string; label: string; type?: string }[])
      : []
    const dataFields = fields.filter((f) => f.type !== 'heading')
    const rows = db
      .prepare(
        'SELECT serial, data, redeemed, createdAt FROM form_records WHERE codeId = ? ORDER BY createdAt',
      )
      .all(req.params.id) as { serial: number | null; data: string; redeemed: number; createdAt: number }[]
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    // 按字段类型格式化值: 评分→星, checklist→异常项清单, 图片/签名→占位
    const fmt = (v: unknown, ft?: string): string => {
      let s = v == null ? '' : String(v)
      if (s.startsWith('data:image')) return ft === 'signature' ? '[签名]' : '[照片]'
      if (ft === 'rating' && s) s = '★'.repeat(Number(s) || 0)
      if (ft === 'checklist' && s.startsWith('{')) {
        try {
          const o = JSON.parse(s) as Record<string, string>
          const bad = Object.entries(o).filter(([, x]) => x !== '是')
          s = bad.length ? `异常: ${bad.map(([k]) => k).join('、')}` : '全部正常'
        } catch {
          /* 保留原文 */
        }
      }
      return s
    }
    const header = ['序号', '时间', ...dataFields.map((f) => esc(f.label)), '核销'].join(',')
    const lines = rows.map((r) => {
      const d = JSON.parse(r.data) as Record<string, unknown>
      return [
        r.serial ?? '',
        new Date(r.createdAt * 1000).toLocaleString('zh-CN', { hour12: false }),
        ...dataFields.map((f) => esc(fmt(d[f.id], f.type))),
        r.redeemed ? '已核销' : '',
      ].join(',')
    })
    logOp(req.user.sub, 'export', req.params.id, '导出表单记录 CSV')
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
    if (!accessInfo(req.params.id, req.user.sub)) return reply.code(404).send({ error: '不存在' })

    const d = parsed.data
    const sets: string[] = ['updatedAt = ?']
    const vals: (string | number | null)[] = [Math.floor(Date.now() / 1000)]
    if (d.title !== undefined) { sets.push('title = ?'); vals.push(d.title) }
    if (d.content !== undefined) { sets.push('content = ?'); vals.push(JSON.stringify(d.content)) }
    if (d.style !== undefined) { sets.push('style = ?'); vals.push(JSON.stringify(d.style)) }
    if (d.fileUrl !== undefined) { sets.push('fileUrl = ?'); vals.push(d.fileUrl ?? null) }
    if (d.fileName !== undefined) { sets.push('fileName = ?'); vals.push(d.fileName ?? null) }
    if (d.fileSize !== undefined) { sets.push('fileSize = ?'); vals.push(d.fileSize ?? null) }
    if (d.accessPass !== undefined) { sets.push('accessPass = ?'); vals.push(d.accessPass ?? null) }
    if (d.expireAt !== undefined) { sets.push('expireAt = ?'); vals.push(d.expireAt ?? null) }
    if (d.scanLimit !== undefined) { sets.push('scanLimit = ?'); vals.push(d.scanLimit ?? null) }
    if (d.webhookUrl !== undefined) { sets.push('webhookUrl = ?'); vals.push(d.webhookUrl ?? null) }
    if (d.taskFreq !== undefined) { sets.push('taskFreq = ?'); vals.push(d.taskFreq ?? null) }
    if (d.folder !== undefined) { sets.push('folder = ?'); vals.push(d.folder ?? null) }
    if (d.pinned !== undefined) { sets.push('pinned = ?'); vals.push(d.pinned) }
    if (d.note !== undefined) { sets.push('note = ?'); vals.push(d.note ?? null) }
    vals.push(req.params.id)

    db.prepare(`UPDATE qr_codes SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
    const updated = db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(req.params.id) as unknown as QrCode
    logOp(req.user.sub, 'update', req.params.id, `改 ${Object.keys(d).join(',')}`)
    return { code: toView(updated) }
  })

  // 删除(仅属主) → 进回收站(软删除, 30 天可恢复)
  app.delete<{ Params: { id: string } }>('/:id', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db
      .prepare('SELECT ownerUserId, title FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string; title: string | null } | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    db.prepare('UPDATE qr_codes SET deletedAt = ?, updatedAt = ? WHERE id = ?').run(
      Math.floor(Date.now() / 1000),
      Math.floor(Date.now() / 1000),
      req.params.id,
    )
    logOp(req.user.sub, 'delete', req.params.id, row.title ?? undefined)
    return { ok: true }
  })

  // 恢复(回收站 → 正常, 仅属主)
  app.post<{ Params: { id: string } }>('/:id/restore', { onRequest: [app.authenticate] }, async (req, reply) => {
    const row = db
      .prepare('SELECT ownerUserId FROM qr_codes WHERE id = ?')
      .get(req.params.id) as unknown as { ownerUserId: string } | undefined
    if (!row || row.ownerUserId !== req.user.sub) return reply.code(404).send({ error: '不存在' })
    db.prepare('UPDATE qr_codes SET deletedAt = NULL, updatedAt = ? WHERE id = ?').run(
      Math.floor(Date.now() / 1000),
      req.params.id,
    )
    logOp(req.user.sub, 'restore', req.params.id)
    return { ok: true }
  })

  // 操作日志(我的最近操作)
  app.get('/op-logs', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare('SELECT action, target, detail, createdAt FROM op_logs WHERE userId = ? ORDER BY createdAt DESC LIMIT 100')
      .all(req.user.sub) as { action: string; target: string | null; detail: string | null; createdAt: number }[]
    return { logs: rows }
  })

  // ==== 协作者管理(仅属主) ====
  app.get<{ Params: { id: string } }>('/:id/collaborators', { onRequest: [app.authenticate] }, async (req, reply) => {
    const a = accessInfo(req.params.id, req.user.sub)
    if (!a) return reply.code(404).send({ error: '不存在' })
    if (!a.isOwner) return reply.code(403).send({ error: '仅属主可管理协作者' })
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.name FROM code_collaborators cc JOIN users u ON u.id = cc.userId WHERE cc.codeId = ?`,
      )
      .all(req.params.id) as { id: string; email: string; name: string }[]
    return { collaborators: rows }
  })

  app.post<{ Params: { id: string } }>('/:id/collaborators', { onRequest: [app.authenticate] }, async (req, reply) => {
    const a = accessInfo(req.params.id, req.user.sub)
    if (!a) return reply.code(404).send({ error: '不存在' })
    if (!a.isOwner) return reply.code(403).send({ error: '仅属主可管理协作者' })
    const { email } = (req.body ?? {}) as { email?: string }
    if (!email) return reply.code(400).send({ error: '请提供协作者邮箱' })
    const target = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined
    if (!target) return reply.code(404).send({ error: '该邮箱未注册' })
    if (target.id === req.user.sub) return reply.code(400).send({ error: '不能添加自己' })
    db.prepare('INSERT OR IGNORE INTO code_collaborators (codeId, userId) VALUES (?, ?)').run(req.params.id, target.id)
    return { ok: true }
  })

  app.delete<{ Params: { id: string; uid: string } }>('/:id/collaborators/:uid', { onRequest: [app.authenticate] }, async (req, reply) => {
    const a = accessInfo(req.params.id, req.user.sub)
    if (!a) return reply.code(404).send({ error: '不存在' })
    if (!a.isOwner) return reply.code(403).send({ error: '仅属主可管理协作者' })
    db.prepare('DELETE FROM code_collaborators WHERE codeId = ? AND userId = ?').run(req.params.id, req.params.uid)
    return { ok: true }
  })

  // 解码: 上传二维码图片识别内容(美化器「上传已有码再美化」入口)
  app.post('/decode', { onRequest: [app.authenticate] }, async (req, reply) => {
    const { imageBase64 } = (req.body ?? {}) as { imageBase64?: string }
    if (!imageBase64) return reply.code(400).send({ error: '请提供 imageBase64' })
    try {
      const buf = Buffer.from(imageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64')
      const img = await Jimp.read(buf)
      const code = jsQR(new Uint8ClampedArray(img.bitmap.data), img.bitmap.width, img.bitmap.height)
      if (!code?.data) return reply.code(422).send({ error: '未能识别出二维码' })
      return { text: code.data }
    } catch {
      return reply.code(422).send({ error: '图片解析失败(支持 PNG/JPEG)' })
    }
  })

  // ==== 批次管理(一物一码: 子码在线表格) ====

  // 我的批次列表(batchId 聚合)
  app.get('/batches', { onRequest: [app.authenticate] }, async (req) => {
    const rows = db
      .prepare(
        `SELECT batchId, COUNT(*) AS count, MAX(createdAt) AS createdAt,
           (SELECT title FROM qr_codes c2 WHERE c2.batchId = qr_codes.batchId LIMIT 1) AS name
         FROM qr_codes WHERE ownerUserId = ? AND batchId IS NOT NULL
         GROUP BY batchId ORDER BY createdAt DESC LIMIT 100`,
      )
      .all(req.user.sub) as { batchId: string; count: number; createdAt: number; name: string | null }[]
    return { batches: rows }
  })

  // 批次子码列表(在线表格编辑用)
  app.get<{ Params: { batchId: string } }>('/batches/:batchId', { onRequest: [app.authenticate] }, async (req, reply) => {
    const rows = db
      .prepare(
        `SELECT id, serialNo, shareCode, title, content FROM qr_codes
         WHERE batchId = ? AND ownerUserId = ? ORDER BY serialNo`,
      )
      .all(req.params.batchId, req.user.sub) as {
        id: string; serialNo: number | null; shareCode: string; title: string | null; content: string | null
      }[]
    if (!rows.length) return reply.code(404).send({ error: '批次不存在' })
    return {
      codes: rows.map((r) => {
        const c = r.content ? (JSON.parse(r.content) as { text?: string; url?: string }) : null
        return { id: r.id, serialNo: r.serialNo, shareCode: r.shareCode, title: r.title, content: c?.text ?? c?.url ?? '' }
      }),
    }
  })

  // 批量改子码(标题/内容): 在线表格保存
  app.post<{ Params: { batchId: string } }>('/batches/:batchId/update', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = z
      .object({
        updates: z
          .array(z.object({ id: z.string().min(1), title: z.string().max(100).optional(), content: z.string().max(2000).optional() }))
          .min(1)
          .max(5000),
      })
      .safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    let affected = 0
    db.exec('BEGIN')
    try {
      for (const u of parsed.data.updates) {
        const row = db
          .prepare('SELECT id, type FROM qr_codes WHERE id = ? AND batchId = ? AND ownerUserId = ?')
          .get(u.id, req.params.batchId, req.user.sub) as { id: string; type: string } | undefined
        if (!row) continue
        if (u.title !== undefined) {
          db.prepare('UPDATE qr_codes SET title = ?, updatedAt = ? WHERE id = ?').run(
            u.title,
            Math.floor(Date.now() / 1000),
            u.id,
          )
        }
        if (u.content !== undefined) {
          const key = row.type === 'url' ? 'url' : 'text'
          const cur = db.prepare('SELECT content FROM qr_codes WHERE id = ?').get(u.id) as { content: string | null }
          const c = cur.content ? (JSON.parse(cur.content) as Record<string, unknown>) : {}
          c[key] = u.content
          db.prepare('UPDATE qr_codes SET content = ?, updatedAt = ? WHERE id = ?').run(
            JSON.stringify(c),
            Math.floor(Date.now() / 1000),
            u.id,
          )
        }
        affected++
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return { ok: true, affected }
  })
}
