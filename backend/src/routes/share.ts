import type { FastifyPluginAsync } from 'fastify'
import { db } from '../db'
import type { QrCode } from '../db/schema'

export const shareRoutes: FastifyPluginAsync = async (app) => {
  // 公开:获取码内容(扫码落地页数据)
  app.get<{ Params: { code: string } }>('/:code', async (req, reply) => {
    const row = db.prepare('SELECT * FROM qr_codes WHERE shareCode = ?').get(req.params.code) as unknown as
      | QrCode
      | undefined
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
      },
    }
  })

  // 公开:记录一次扫码访问(落地页打开时调用)
  app.post<{ Params: { code: string } }>('/:code/scan', async (req, reply) => {
    const row = db.prepare('SELECT id FROM qr_codes WHERE shareCode = ?').get(req.params.code) as unknown as
      | { id: string }
      | undefined
    if (!row) return reply.code(404).send({ error: '码不存在' })

    db.prepare('UPDATE qr_codes SET scanCount = scanCount + 1 WHERE id = ?').run(row.id)
    const u = db.prepare('SELECT scanCount FROM qr_codes WHERE id = ?').get(row.id) as unknown as
      | { scanCount: number }
      | undefined
    return { scanCount: u?.scanCount ?? 0 }
  })
}
