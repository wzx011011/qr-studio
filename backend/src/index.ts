import Fastify from 'fastify'
import jwt from '@fastify/jwt'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import staticPlugin from '@fastify/static'
import { env } from './env'
import { initSchema } from './db/schema'
import authPlugin from './plugins/auth'
import { authRoutes } from './routes/auth'
import { codesRoutes } from './routes/codes'
import { uploadRoutes } from './routes/upload'
import { shareRoutes } from './routes/share'
import { openRoutes } from './routes/open'
import { wxRoutes } from './routes/wx'
import { historyRoutes } from './routes/history'
import { notificationRoutes } from './routes/notifications'
import { subscriptionRoutes } from './routes/subscriptions'
import { workbenchRoutes } from './routes/workbench'

// 启动时建表(幂等)
initSchema()

// trustProxy: 经 nginx/frp 转发时 req.ip 取 X-Forwarded-For 里的真实客户端 IP
const app = Fastify({ logger: true, trustProxy: true })

await app.register(cors, { origin: true, credentials: true })
await app.register(jwt, { secret: env.JWT_SECRET })
await app.register(multipart, { limits: { fileSize: env.UPLOAD_LIMIT } })
await app.register(authPlugin)

await app.register(authRoutes, { prefix: '/api/auth' })
await app.register(codesRoutes, { prefix: '/api/codes' })
await app.register(uploadRoutes, { prefix: '/api/upload' })
await app.register(shareRoutes, { prefix: '/api/share' })
await app.register(openRoutes, { prefix: '/api/open' })
await app.register(wxRoutes, { prefix: '/api/wx' })
await app.register(historyRoutes, { prefix: '/api/history' })
await app.register(notificationRoutes, { prefix: '/api/notifications' })
await app.register(subscriptionRoutes, { prefix: '/api/subscriptions' })
await app.register(workbenchRoutes, { prefix: '/api/work' })

// 文件静态服务:/uploads/* → UPLOAD_DIR
await app.register(staticPlugin, {
  root: env.UPLOAD_DIR,
  prefix: '/uploads/',
  decorateReply: false,
})

app.setErrorHandler((err, _req, reply) => {
  const e = err as Error & { statusCode?: number }
  app.log.error(e)
  reply.code(e.statusCode ?? 500).send({ error: e.message || '服务器错误' })
})

const start = async () => {
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    app.log.info(`后端已启动: http://0.0.0.0:${env.PORT}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}
start()
