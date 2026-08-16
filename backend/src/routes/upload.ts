import type { FastifyPluginAsync } from 'fastify'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { env } from '../env'
import { generateFileName } from '../lib/share-code'

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  app.post('/', { onRequest: [app.authenticate] }, async (req, reply) => {
    const data = await req.file()
    if (!data) return reply.code(400).send({ error: '未提供文件' })

    // 小程序相册等来源的 tempFilePath 无扩展名, 允许 ?name= 指定原始文件名(仅取其扩展名)
    const queryName = (req.query as { name?: string } | undefined)?.name
    const originName = (queryName && queryName.trim()) || data.filename || 'file'

    fs.mkdirSync(env.UPLOAD_DIR, { recursive: true })
    const savedName = generateFileName(originName)
    const dest = path.join(env.UPLOAD_DIR, savedName)
    await pipeline(data.file, fs.createWriteStream(dest))

    const stat = fs.statSync(dest)
    return {
      fileUrl: `/uploads/${savedName}`,
      fileName: originName,
      fileSize: stat.size,
    }
  })
}
