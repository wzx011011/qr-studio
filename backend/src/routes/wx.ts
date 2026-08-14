import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { db } from '../db'
import type { User } from '../db/schema'
import { msgSecCheck, getWxaCode } from '../lib/wx'

export const wxRoutes: FastifyPluginAsync = async (app) => {
  /**
   * 生成带参数的小程序码(微信码真码): scene=活码 shareCode, 扫码进小程序落地页。
   * 返回 base64 PNG; 未配置 WX_APPID/SECRET 或小程序未发布时给出可读错误。
   */
  app.post('/acode', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = z.object({ scene: z.string().min(1).max(32), page: z.string().optional() }).safeParse(req.body)
    if (!parsed.success) return reply.code(400).send({ error: '参数错误' })
    try {
      const buf = await getWxaCode(parsed.data.scene, parsed.data.page)
      return { dataUrl: `data:image/png;base64,${buf.toString('base64')}` }
    } catch (e) {
      return reply.code(502).send({ error: e instanceof Error ? e.message : '生成小程序码失败' })
    }
  })

  /**
   * 内容安全预检(小程序创建活码前调用)。
   * 设计为独立接口,不插入 /api/codes 链路 —— H5 创建流程完全不受影响。
   * 从登录态拿 openid 调 msgSecCheck;邮箱注册用户无 openid 直接放行。
   */
  app.post('/check-content', { onRequest: [app.authenticate] }, async (req, reply) => {
    const parsed = z.object({ content: z.string().max(250000) }).safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: '参数错误' })
    }
    const user = db.prepare('SELECT openid FROM users WHERE id = ?').get(req.user.sub) as
      | Pick<User, 'openid'>
      | undefined
    // 邮箱注册用户无 openid,无法走微信检测,直接放行
    if (!user?.openid) return { suggest: 'pass' as const }

    try {
      const result = await msgSecCheck(parsed.data.content, user.openid)
      return result
    } catch (e) {
      // 检测服务异常时不阻断业务,降级放行(避免微信接口抖动影响可用性)
      req.log.error({ err: e }, '内容安全检测异常')
      return { suggest: 'pass' as const }
    }
  })
}
