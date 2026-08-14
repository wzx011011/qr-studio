import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId } from '../lib/share-code'
import { sendNotifyMail, mailEnabled } from '../lib/mail'
import { bumpScanNotification, pushNotification } from './notifications'

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // 公开:获取码内容(扫码落地页数据)
  // 密码保护/已过期/达上限时不返回 content,由相应解锁/提示页处理
  app.get<{ Params: { code: string } }>('/:code', async (req, reply) => {
    const row = db
      .prepare(
        `SELECT q.*, u.plan AS ownerPlan, u.brandName AS ownerBrandName
         FROM qr_codes q JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ?`,
      )
      .get(req.params.code) as unknown as (QrCode & { ownerPlan: string; ownerBrandName: string | null }) | undefined
    if (!row) return reply.code(404).send({ error: '码不存在或已删除' })

    const now = Math.floor(Date.now() / 1000)
    const expired = row.expireAt != null && now > row.expireAt
    const limitReached = row.scanLimit != null && row.scanCount >= row.scanLimit
    const locked = !!row.accessPass

    const base = {
      type: row.type,
      title: row.title,
      fileUrl: row.fileUrl,
      fileName: row.fileName,
      fileSize: row.fileSize,
      scanCount: row.scanCount,
      ownerPlan: row.ownerPlan,
      brandName: row.ownerBrandName,
      hasPass: locked,
      expireAt: row.expireAt,
      scanLimit: row.scanLimit,
      expired,
      limitReached,
    }
    if (expired || limitReached || locked) return { code: base }
    return {
      code: {
        ...base,
        content: row.content ? JSON.parse(row.content) : null,
        style: row.style ? JSON.parse(row.style) : null,
      },
    }
  })

  // 公开:密码解锁 → 返回完整内容
  app.post<{ Params: { code: string } }>('/:code/unlock', async (req, reply) => {
    const row = db
      .prepare(
        `SELECT q.*, u.plan AS ownerPlan, u.brandName AS ownerBrandName
         FROM qr_codes q JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ?`,
      )
      .get(req.params.code) as unknown as (QrCode & { ownerPlan: string; ownerBrandName: string | null }) | undefined
    if (!row) return reply.code(404).send({ error: '码不存在或已删除' })
    if (!row.accessPass) return reply.code(400).send({ error: '该码无需密码' })

    const { pass } = (req.body ?? {}) as { pass?: string }
    if (!pass || pass !== row.accessPass) return reply.code(401).send({ error: '密码错误' })

    const now = Math.floor(Date.now() / 1000)
    const expired = row.expireAt != null && now > row.expireAt
    const limitReached = row.scanLimit != null && row.scanCount >= row.scanLimit
    if (expired) return reply.code(410).send({ error: '该码已过期' })
    if (limitReached) return reply.code(429).send({ error: '该码已达扫码上限' })

    return {
      code: {
        type: row.type,
        title: row.title,
        content: row.content ? JSON.parse(row.content) : null,
        style: row.style ? JSON.parse(row.style) : null,
        fileUrl: row.fileUrl,
        fileName: row.fileName,
        fileSize: row.fileSize,
        scanCount: row.scanCount,
        ownerPlan: row.ownerPlan,
        brandName: row.ownerBrandName,
        hasPass: true,
        expireAt: row.expireAt,
        scanLimit: row.scanLimit,
        expired: false,
        limitReached: false,
      },
    }
  })

  // 公开:记录一次扫码访问(落地页打开时调用); 达上限则不再累计
  app.post<{ Params: { code: string } }>('/:code/scan', async (req, reply) => {
    const row = db
      .prepare('SELECT id, scanCount, scanLimit FROM qr_codes WHERE shareCode = ?')
      .get(req.params.code) as unknown as
      | { id: string; scanCount: number; scanLimit: number | null }
      | undefined
    if (!row) return reply.code(404).send({ error: '码不存在' })
    if (row.scanLimit != null && row.scanCount >= row.scanLimit) {
      return { scanCount: row.scanCount, limited: true }
    }

    const scanId = generateId()
    const ip = req.ip || null
    db.prepare('INSERT INTO scans (id, codeId, ua, ip) VALUES (?, ?, ?, ?)').run(
      scanId,
      row.id,
      (req.headers['user-agent'] as string) || null,
      ip,
    )
    db.prepare('UPDATE qr_codes SET scanCount = scanCount + 1 WHERE id = ?').run(row.id)
    // 应用内通知(工作台「通知列表」):按码×天聚合
    bumpScanNotification(row.id)
    const u = db.prepare('SELECT scanCount FROM qr_codes WHERE id = ?').get(row.id) as unknown as
      | { scanCount: number }
      | undefined

    // 异步解析扫码城市(公网IP; 失败忽略, 不影响响应)
    if (ip && !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fe80)/i.test(ip)) {
      fetch(`http://ip-api.com/json/${ip}?fields=status,city&lang=zh-CN`, { signal: AbortSignal.timeout(3000) })
        .then((r) => r.json() as Promise<{ status: string; city?: string }>)
        .then((j) => {
          if (j.status === 'success' && j.city) {
            db.prepare('UPDATE scans SET city = ? WHERE id = ?').run(j.city, scanId)
          }
        })
        .catch(() => {})
    }

    return { scanCount: u?.scanCount ?? 0 }
  })

  // 公开:表单提交(仅 form 类型码)
  app.post<{ Params: { code: string } }>('/:code/submit', async (req, reply) => {
    const row = db
      .prepare('SELECT id, type, content, webhookUrl FROM qr_codes WHERE shareCode = ?')
      .get(req.params.code) as unknown as
      | { id: string; type: string; content: string | null; webhookUrl: string | null }
      | undefined
    if (!row) return reply.code(404).send({ error: '码不存在或已删除' })
    if (row.type !== 'form') return reply.code(400).send({ error: '该码不支持表单提交' })

    const data = req.body as Record<string, unknown>
    if (!data || typeof data !== 'object') return reply.code(400).send({ error: '提交数据无效' })

    // 必填校验(与前端一致,防绕过)
    const fields = row.content
      ? ((JSON.parse(row.content).fields ?? []) as { id: string; label: string; required?: boolean }[])
      : []
    for (const f of fields) {
      if (f.required && !data[f.id]) return reply.code(400).send({ error: `「${f.label}」为必填项` })
    }

    db.prepare('INSERT INTO form_records (id, codeId, data, ua) VALUES (?, ?, ?, ?)').run(
      generateId(),
      row.id,
      JSON.stringify(data),
      (req.headers['user-agent'] as string) || null,
    )

    // 应用内通知:新提交推给码属主(工作台「通知列表」)
    {
      const owner = db
        .prepare(
          'SELECT q.title, q.ownerUserId FROM qr_codes q JOIN users u ON u.id = q.ownerUserId WHERE q.id = ?',
        )
        .get(row.id) as { title: string | null; ownerUserId: string } | undefined
      if (owner) {
        const t = owner.title || '表单'
        const firstVal = Object.values(data)[0]
        pushNotification(
          owner.ownerUserId,
          'record',
          `「${t}」收到新表单提交`,
          firstVal != null ? String(firstVal).slice(0, 40) : '点击查看详情',
          row.id,
        )
      }
    }

    // 通知钩子: 新提交给码属主发邮件(仅付费用户 + 有效邮箱 + SMTP已配置;失败不阻断提交)
    if (mailEnabled()) {
      try {
        const owner = db
          .prepare(
            `SELECT u.email, u.plan, q.title FROM qr_codes q JOIN users u ON u.id = q.ownerUserId WHERE q.id = ?`,
          )
          .get(row.id) as { email: string; plan: string; title: string | null } | undefined
        if (owner && owner.plan !== 'free' && owner.email && !owner.email.endsWith('@local')) {
          const title = owner.title || '表单'
          const summary = Object.entries(data)
            .map(([k, v]) => `${escapeHtml(String(k))}: ${escapeHtml(String(v).slice(0, 60))}`)
            .join('<br>')
          sendNotifyMail(
            owner.email,
            `【码力】新表单提交 · ${title}`,
            `<p>您的码「${escapeHtml(title)}」收到新提交:</p><p>${summary}</p>`,
          ).catch(() => {})
        }
      } catch {
        /* 通知失败不影响提交 */
      }
    }

    // webhook 回调(开放API的一部分; 异步触发, 失败忽略)
    if (row.webhookUrl) {
      fetch(row.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          event: 'form_submit',
          codeId: row.id,
          shareCode: req.params.code,
          data,
          at: Math.floor(Date.now() / 1000),
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {})
    }

    return { ok: true }
  })
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}
