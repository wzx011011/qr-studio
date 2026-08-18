import type { FastifyPluginAsync } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { env } from '../env'
import { db } from '../db'
import { generateFileName } from '../lib/share-code'

// 单文件上限按 plan: 免费版 50MB, 付费版 500MB
const PLAN_FILE_LIMIT: Record<string, number> = {
  free: 50 * 1024 * 1024,
  personal: 500 * 1024 * 1024,
  enterprise: 500 * 1024 * 1024,
}

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const data = await req.file()
    if (!data) return reply.code(400).send({ error: '未提供文件' })

    // 小程序相册等来源的 tempFilePath 无扩展名, 允许 ?name= 指定原始文件名(仅取其扩展名)
    const queryName = (req.query as { name?: string } | undefined)?.name
    const originName = (queryName && queryName.trim()) || data.filename || 'file'

    const user = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.sub) as
      | { plan: string }
      | undefined
    const limit = PLAN_FILE_LIMIT[user?.plan ?? 'free'] ?? PLAN_FILE_LIMIT.free

    fs.mkdirSync(env.UPLOAD_DIR, { recursive: true })
    const savedName = generateFileName(originName)
    const dest = path.join(env.UPLOAD_DIR, savedName)
    await pipeline(data.file, fs.createWriteStream(dest))

    const stat = fs.statSync(dest)
    if (stat.size > limit) {
      fs.unlinkSync(dest)
      return reply
        .code(403)
        .send({ error: '单文件超出当前版本上限（免费版 50MB，付费版 500MB），请压缩后上传或升级版本' })
    }
    return {
      fileUrl: `/uploads/${savedName}`,
      fileName: originName,
      fileSize: stat.size,
    }
  })
}
