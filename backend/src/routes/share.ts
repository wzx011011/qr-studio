import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'
import type { QrCode } from '../db/schema'
import { generateId } from '../lib/share-code'

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // 公开:获取码内容(扫码落地页数据)
  app.get<{ Params: { code: string } }>('/:code', async (req, reply) => {
    const row = db
      .prepare(
        `SELECT q.*, u.plan AS ownerPlan, u.brandName AS ownerBrandName
         FROM qr_codes q JOIN users u ON u.id = q.ownerUserId
         WHERE q.shareCode = ?`,
      )
      .get(req.params.code) as unknown as (QrCode & { ownerPlan: string; ownerBrandName: string | null }) | undefined
    if (!row) return reply.code(404).send({ error: '码不存在或已删除' })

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
      },
    }
  })

  // 公开:记录一次扫码访问(落地页打开时调用)
  app.post<{ Params: { code: string } }>('/:code/scan', async (req, reply) => {
    const row = db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(req.params.code) as unknown as
      | { id: string }
      | undefined
    if (!row) return reply.code(404).send({ error: '码不存在' })

    // 记录扫码详情(用于统计趋势/设备),同时累计 scanCount
    db.prepare('INSERT INTO scans (id, codeId, ua, ip) VALUES (?, ?, ?, ?)').run(
      generateId(),
      row.id,
      (req.headers['user-agent'] as string) || null,
      req.ip || null,
    )
    db.prepare('UPDATE qr_codes SET scanCount = scanCount + 1 WHERE id = ?').run(row.id)
    const u = db.prepare('SELECT scanCount FROM qr_codes WHERE id = ?').get(row.id) as unknown as
      | { scanCount: number }
      | undefined
    return { scanCount: u?.scanCount ?? 0 }
  })

  // 公开:表单提交(仅 form 类型码)
  app.post<{ Params: { code: string } }>('/:code/submit', async (req, reply) => {
    const row = db
      .prepare('SELECT id, type, content FROM qr_codes WHERE shareCode = ?')
      .get(req.params.code) as unknown as { id: string; type: string; content: string | null } | undefined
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
    return { ok: true }
  })
}
