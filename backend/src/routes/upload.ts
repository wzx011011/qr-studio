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

    fs.mkdirSync(env.UPLOAD_DIR, { recursive: true })
    const savedName = generateFileName(data.filename || 'file')
    const dest = path.join(env.UPLOAD_DIR, savedName)
    await pipeline(data.file, fs.createWriteStream(dest))

    const stat = fs.statSync(dest)
    return {
      fileUrl: `/uploads/${savedName}`,
      fileName: data.filename,
      fileSize: stat.size,
    }
  })
}
