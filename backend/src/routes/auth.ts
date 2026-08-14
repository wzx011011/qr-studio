import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { User } from '../db/schema'
import { hashPassword, verifyPassword, publicUser } from '../lib/auth'
import { generateId } from '../lib/share-code'

const credentials = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(72),
})
const registerSchema = credentials.extend({ name: z.string().min(1).max(40) })

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post('/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { email, password, name } = parsed.data

    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
      return reply.code(409).send({ error: '该邮箱已注册' })
    }
    const id = generateId()
    db.prepare('INSERT INTO users (id, email, name, passwordHash) VALUES (?, ?, ?, ?)').run(
      id,
      email,
      name,
      hashPassword(password),
    )
    const token = app.jwt.sign({ sub: id }, { expiresIn: '7d' })
    return { user: { id, email, name, plan: 'free', brandName: null }, token }
  })

  app.post('/login', async (req, reply) => {
    const parsed = credentials.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { email, password } = parsed.data

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as unknown as User | undefined
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return reply.code(401).send({ error: '邮箱或密码错误' })
    }
    const token = app.jwt.sign({ sub: user.id }, { expiresIn: '7d' })
    return { user: publicUser(user), token }
  })

  app.get('/me', { onRequest: [app.authenticate] }, async (req, reply) => {
    const user = db
      .prepare('SELECT id, email, name, plan, brandName FROM users WHERE id = ?')
      .get(req.user.sub) as unknown as { id: string; email: string; name: string; plan: string; brandName: string | null } | undefined
    if (!user) return reply.code(404).send({ error: '用户不存在' })
    return { user }
  })
}
