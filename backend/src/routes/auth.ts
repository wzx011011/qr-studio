import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { User } from '../db/schema'
import { hashPassword, verifyPassword, publicUser } from '../lib/auth'
import { generateId } from '../lib/share-code'
import { code2session } from '../lib/wx'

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
    return { user: { id, email, name }, token }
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

  // 微信小程序登录:wx.login 的 code 换 openid,查/建用户后签发同样的 JWT
  app.post('/wx-login', async (req, reply) => {
    const parsed = z.object({ code: z.string().min(1) }).safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误', detail: parsed.error.flatten() })
    }
    const { code } = parsed.data

    let openid: string
    try {
      openid = (await code2session(code)).openid
    } catch {
      return reply.code(400).send({ error: '微信登录失败,code 无效或已过期' })
    }

    let user = db.prepare('SELECT * FROM users WHERE openid = ?').get(openid) as unknown as
      | User
      | undefined
    if (!user) {
      // 首次登录自动建号:email/passwordHash 用占位(满足 NOT NULL,永不用于登录)
      const id = generateId()
      db.prepare(
        'INSERT INTO users (id, email, name, passwordHash, openid) VALUES (?, ?, ?, ?, ?)',
      ).run(id, `wx_${openid}@local`, '微信用户', hashPassword(generateId()), openid)
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as User
    }

    const token = app.jwt.sign({ sub: user.id }, { expiresIn: '7d' })
    return { user: publicUser(user), token }
  })

  app.get('/me', { onRequest: [app.authenticate] }, async (req, reply) => {
    const user = db
      .prepare('SELECT id, email, name FROM users WHERE id = ?')
      .get(req.user.sub) as unknown as { id: string; email: string; name: string } | undefined
    if (!user) return reply.code(404).send({ error: '用户不存在' })
    return { user }
  })
}
