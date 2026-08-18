import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId } from '../lib/share-code'
import { sendNotifyMail, mailEnabled } from '../lib/mail'
import { aiEnabled, aiChat, aiChatVision, rateLimit } from '../lib/ai'
import { bumpScanNotification, pushNotification } from './notifications'

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // 公开:获取码内容(扫码落地页数据)
  // 密码保护/已过期/达上限时不返回 content,由相应解锁/提示页处理;回收站(软删除)的码不可访问
  app.get<{ Params: { code: string } }>('/:code', async (req, reply) => {
    const row = db
      .prepare(
        `SELECT q.*, u.plan AS ownerPlan, u.brandName AS ownerBrandName
         FROM qr_codes q JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ? AND q.deletedAt IS NULL`,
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
      aiReady: aiEnabled(),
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
      .prepare('SELECT id, scanCount, scanLimit FROM qr_codes WHERE shareCode = ? AND deletedAt IS NULL')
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
      .prepare('SELECT id, type, content, webhookUrl FROM qr_codes WHERE shareCode = ? AND deletedAt IS NULL')
      .get(req.params.code) as unknown as
      | { id: string; type: string; content: string | null; webhookUrl: string | null }
      | undefined
    if (!row) return reply.code(404).send({ error: '码不存在或已删除' })
    if (row.type !== 'form') return reply.code(400).send({ error: '该码不支持表单提交' })

    const data = req.body as Record<string, unknown>
    if (!data || typeof data !== 'object') return reply.code(400).send({ error: '提交数据无效' })

    // 必填/格式校验 + 显隐规则剥离(与前端一致,防绕过)
    const fields = row.content
      ? ((JSON.parse(row.content).fields ?? []) as {
          id: string; label: string; required?: boolean; type?: string; aiReview?: boolean
          visibleWhen?: { field: string; option: string }
        }[])
      : []
    const isVisible = (f: (typeof fields)[number]) =>
      !f.visibleWhen || data[f.visibleWhen.field] === f.visibleWhen.option
    for (const f of fields) {
      if (f.type === 'heading' || !isVisible(f)) continue
      const v = data[f.id]
      if (f.required && !v) return reply.code(400).send({ error: `「${f.label}」为必填项` })
      if (typeof v === 'string' && v) {
        if (f.type === 'phone' && !/^1[3-9]\d{9}$/.test(v)) {
          return reply.code(400).send({ error: `「${f.label}」手机号格式不正确` })
        }
        if (f.type === 'idcard' && !isValidIdCard(v)) {
          return reply.code(400).send({ error: `「${f.label}」身份证号校验未通过` })
        }
      }
    }
    // 隐藏字段的值不落库; heading 无值
    for (const f of fields) {
      if (f.type === 'heading' || !isVisible(f)) delete data[f.id]
    }

    // AI 图片审核: 字段开启 aiReview + AI 已配置 + 值为图片 dataURL → 视觉模型判断
    // 审核不通过拒绝提交; AI 调用本身失败则放行(fail-open, 不阻断业务)
    if (aiEnabled()) {
      for (const f of fields) {
        if (!f.aiReview || f.type !== 'image') continue
        const v = data[f.id]
        if (typeof v !== 'string' || !v.startsWith('data:image')) continue
        if (!rateLimit(`rev:${req.ip}`, 10)) continue // 限频内跳过审核, 交由后台人工
        try {
          const raw = await aiChatVision(
            v,
            '你是内容审核员。判断这张图片是否包含色情、暴力、违禁品等违规内容,或与现场拍照留痕场景明显无关(如纯网络表情包)。只输出 JSON: {"pass":true/false,"reason":"简短原因"}',
            120,
          )
          const verdict = JSON.parse(raw.replace(/```json|```/g, '').trim()) as { pass?: boolean; reason?: string }
          if (verdict.pass === false) {
            return reply.code(400).send({ error: `「${f.label}」图片未通过审核: ${verdict.reason ?? '内容不合规'}` })
          }
        } catch {
          // 审核失败不阻断
        }
      }
    }

    // 填写规则校验(时段/防重复/每日上限)
    const settings = row.content
      ? ((JSON.parse(row.content).settings ?? {}) as {
          maxPerDay?: number; oncePerUser?: boolean; startAt?: number; endAt?: number
        })
      : {}
    const now = Math.floor(Date.now() / 1000)
    if (settings.startAt && now < settings.startAt) return reply.code(429).send({ error: '尚未开始填写' })
    if (settings.endAt && now > settings.endAt) return reply.code(429).send({ error: '填写时间已截止' })
    const clientIp = req.ip || null
    if (settings.oncePerUser && clientIp) {
      const dup = db
        .prepare('SELECT 1 AS ok FROM form_records WHERE codeId = ? AND ip = ? LIMIT 1')
        .get(row.id, clientIp)
      if (dup) return reply.code(429).send({ error: '您已提交过，请勿重复提交' })
    }
    if (settings.maxPerDay) {
      const dayStart = Math.floor(new Date(new Date().toLocaleDateString()).getTime() / 1000)
      const { c } = db
        .prepare('SELECT COUNT(*) AS c FROM form_records WHERE codeId = ? AND createdAt >= ?')
        .get(row.id, dayStart) as { c: number }
      if (c >= settings.maxPerDay) return reply.code(429).send({ error: `今日名额已满(限 ${settings.maxPerDay} 次/天)` })
    }

    // 凭证序号 = 该码累计提交数 + 1
    const serial =
      (db.prepare('SELECT COUNT(*) AS c FROM form_records WHERE codeId = ?').get(row.id) as { c: number }).c + 1
    db.prepare('INSERT INTO form_records (id, codeId, data, ua, ip, serial) VALUES (?, ?, ?, ?, ?, ?)').run(
      generateId(),
      row.id,
      JSON.stringify(data),
      (req.headers['user-agent'] as string) || null,
      clientIp,
      serial,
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

    return { ok: true, serial }
  })

  // 公开:落地页「最近记录」(动态档案; 仅 settings.publicRecords 开启时, 且只回已通过记录)
  app.get<{ Params: { code: string } }>('/:code/records', async (req, reply) => {
    const row = db
      .prepare('SELECT id, type, content FROM qr_codes WHERE shareCode = ? AND deletedAt IS NULL')
      .get(req.params.code) as unknown as { id: string; type: string; content: string | null } | undefined
    if (!row || row.type !== 'form') return reply.code(404).send({ error: '码不存在' })

    const settings = row.content
      ? ((JSON.parse(row.content).settings ?? {}) as { publicRecords?: 'off' | 'summary' | 'detail' })
      : {}
    if (!settings.publicRecords || settings.publicRecords === 'off') {
      return reply.code(403).send({ error: '未开放记录展示' })
    }
    const detail = settings.publicRecords === 'detail'
    const fields = row.content
      ? ((JSON.parse(row.content).fields ?? []) as { id: string; label: string; type?: string }[])
      : []
    const rows = db
      .prepare(
        `SELECT serial, data, createdAt FROM form_records
         WHERE codeId = ? AND status = 'approved' ORDER BY createdAt DESC LIMIT 5`,
      )
      .all(row.id) as { serial: number | null; data: string; createdAt: number }[]
    return {
      records: rows.map((r) => {
        const d = JSON.parse(r.data) as Record<string, unknown>
        const summary = detail
          ? fields
              .filter((f) => f.type !== 'heading')
              .slice(0, 3)
              .map((f) => {
                let s = String(d[f.id] ?? '')
                if (f.type === 'rating' && s) s = '★'.repeat(Number(s) || 0)
                if (f.type === 'checklist' && s.startsWith('{')) {
                  try {
                    const o = JSON.parse(s) as Record<string, string>
                    const bad = Object.entries(o).filter(([, x]) => x !== '是')
                    s = bad.length ? `异常${bad.length}项` : '全部正常'
                  } catch {
                    /* 保留原文 */
                  }
                }
                if (s.startsWith('data:image')) s = '[照片]'
                return `${f.label}: ${s.slice(0, 30)}`
              })
              .join(' · ')
          : ''
        return { serial: r.serial, createdAt: r.createdAt, summary }
      }),
    }
  })

  // 公开: AI 解读码内容(问答) — 需配置 AI_API_KEY; 每 IP 6次/分钟
  app.post<{ Params: { code: string } }>('/:code/ask', async (req, reply) => {
    if (!aiEnabled()) return reply.code(404).send({ error: 'AI 功能未开启' })
    if (!rateLimit(`ask:${req.ip}`)) return reply.code(429).send({ error: '提问太频繁,请稍后再试' })
    const { question } = (req.body ?? {}) as { question?: string }
    if (!question || !question.trim()) return reply.code(400).send({ error: '请输入问题' })

    const row = db
      .prepare(
        `SELECT q.title, q.type, q.content, u.plan FROM qr_codes q
         JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ? AND q.deletedAt IS NULL`,
      )
      .get(req.params.code) as { title: string | null; type: string; content: string | null; plan: string } | undefined
    if (!row) return reply.code(404).send({ error: '码不存在' })
    // AI 解读为付费功能(码主 plan 决定)
    if (row.plan === 'free') {
      return reply.code(403).send({ error: 'AI 问答为付费版功能,码主升级后可用' })
    }

    try {
      const answer = await aiChat(
        [
          {
            role: 'system',
            content:
              '你是二维码落地页的智能助手。根据页面内容简洁回答用户问题, 中文, 不超过200字。内容无法回答时如实说明。',
          },
          { role: 'user', content: `页面标题: ${row.title ?? '(无)'}\n页面内容(JSON):\n${row.content?.slice(0, 4000) ?? '(空)'}\n\n用户问题: ${question.trim()}` },
        ],
        300,
      )
      return { answer }
    } catch (e) {
      return reply.code(502).send({ error: 'AI 服务暂不可用,请稍后再试' })
    }
  })

  // 公开: AI 帮填表单 — 传入字段定义, AI 生成建议值; 每 IP 6次/分钟
  app.post<{ Params: { code: string } }>('/:code/aifill', async (req, reply) => {
    if (!aiEnabled()) return reply.code(404).send({ error: 'AI 功能未开启' })
    if (!rateLimit(`fill:${req.ip}`)) return reply.code(429).send({ error: '操作太频繁,请稍后再试' })
    const { hint } = (req.body ?? {}) as { hint?: string }
    const row = db
      .prepare(
        `SELECT q.title, q.content, u.plan FROM qr_codes q
         JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ? AND q.deletedAt IS NULL`,
      )
      .get(req.params.code) as { title: string | null; content: string | null; plan: string } | undefined
    if (!row) return reply.code(404).send({ error: '码不存在' })
    // AI 帮填为付费功能(码主 plan 决定)
    if (row.plan === 'free') {
      return reply.code(403).send({ error: 'AI 帮填为付费版功能,码主升级后可用' })
    }
    const fields = row.content
      ? ((JSON.parse(row.content).fields ?? []) as { id: string; label: string; type: string; options?: string[] }[])
      : []
    if (fields.length === 0) return reply.code(400).send({ error: '无表单字段' })

    try {
      const schema = fields
        .map((f) => ({ id: f.id, label: f.label, type: f.type, options: f.options }))
      const raw = await aiChat(
        [
          {
            role: 'system',
            content:
              '为表单字段生成合理的示例填写值。只输出 JSON 对象(键=字段id, 值=字符串), 不要输出其他文字。单选字段必须从 options 中选一个。数字字段输出纯数字。日期字段输出 YYYY-MM-DD。',
          },
          {
            role: 'user',
            content: `表单: ${row.title ?? ''}\n字段: ${JSON.stringify(schema)}\n用户补充说明: ${hint?.slice(0, 200) || '无'}\n请生成填写值 JSON。`,
          },
        ],
        400,
      )
      const jsonText = raw.replace(/```json|```/g, '').trim()
      const values = JSON.parse(jsonText) as Record<string, string>
      return { values }
    } catch {
      return reply.code(502).send({ error: 'AI 生成失败,请手动填写' })
    }
  })
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)
}

/** 身份证 18 位校验码(GB 11643) */
function isValidIdCard(v: string): boolean {
  if (!/^\d{17}[\dX]$/.test(v)) return false
  const W = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
  const codes = '10X98765432'
  let sum = 0
  for (let i = 0; i < 17; i++) sum += Number(v[i]) * W[i]
  return codes[sum % 11] === v[17]
}
