import path from 'node:path'

function required(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback
  if (!value) throw new Error(`缺少环境变量 ${key}`)
  return value
}

export const env = {
  PORT: Number(process.env.PORT ?? 3000),
  // 生产必须通过环境变量覆盖;开发给个默认值方便本地启动
  JWT_SECRET: required('JWT_SECRET', 'dev-insecure-secret-change-me'),
  DATA_DIR: process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? path.resolve(process.cwd(), 'uploads'),
  // 上传单文件大小上限(字节),默认 200MB(支持音视频)
  UPLOAD_LIMIT: Number(process.env.UPLOAD_LIMIT ?? 200 * 1024 * 1024),
  // 邮件通知 SMTP(留空则禁用通知功能)
  SMTP_HOST: process.env.SMTP_HOST ?? '',
  SMTP_PORT: Number(process.env.SMTP_PORT ?? 465),
  SMTP_USER: process.env.SMTP_USER ?? '',
  SMTP_PASS: process.env.SMTP_PASS ?? '',
  SMTP_FROM: process.env.SMTP_FROM ?? '',
  // 微信小程序:AppID / AppSecret(联调时填,留空则微信相关接口会报错但后端仍可启动)
  WX_APPID: process.env.WX_APPID ?? '',
  WX_SECRET: process.env.WX_SECRET ?? '',
  // AI 能力(OpenAI 兼容接口, 如智谱GLM; 留空则禁用 AI 功能)
  AI_API_KEY: process.env.AI_API_KEY ?? '',
  AI_BASE_URL: process.env.AI_BASE_URL ?? 'https://open.bigmodel.cn/api/paas/v4',
  AI_MODEL: process.env.AI_MODEL ?? 'glm-4-flash',
  AI_VISION_MODEL: process.env.AI_VISION_MODEL ?? 'glm-4v-flash',
  isProd: process.env.NODE_ENV === 'production',
}
