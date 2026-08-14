import nodemailer from 'nodemailer'
import { env } from '../env'

let transporter: nodemailer.Transporter | null = null

function getTransporter() {
  if (transporter) return transporter
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return null
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  })
  return transporter
}

/** SMTP 是否已配置(可用于前端展示"通知已开启") */
export function mailEnabled() {
  return !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM)
}

/**
 * 发送通知邮件。
 * SMTP 未配置或发送失败只记日志,不抛错(绝不阻断表单提交等业务流程)。
 */
export async function sendNotifyMail(to: string, subject: string, html: string) {
  const t = getTransporter()
  if (!t || !env.SMTP_FROM) return false
  try {
    await t.sendMail({ from: env.SMTP_FROM, to, subject, html })
    return true
  } catch (e) {
    console.error('[mail] 发送失败:', e)
    return false
  }
}
