import { env } from '../env'

const WX_API = 'https://api.weixin.qq.com'

/** access_token 内存缓存(有效期约 2 小时,提前 5 分钟刷新) */
let tokenCache: { token: string; expiresAt: number } | null = null

/** 获取小程序全局接口调用凭据 access_token(带缓存) */
export async function getAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAt) return tokenCache.token
  if (!env.WX_APPID || !env.WX_SECRET) {
    throw new Error('未配置 WX_APPID / WX_SECRET')
  }
  const url = `${WX_API}/cgi-bin/token?grant_type=client_credential&appid=${env.WX_APPID}&secret=${env.WX_SECRET}`
  const res = await fetch(url)
  const data = (await res.json()) as { access_token?: string; expires_in?: number; errmsg?: string }
  if (!data.access_token) throw new Error(`获取 access_token 失败: ${data.errmsg ?? '未知错误'}`)
  tokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + ((data.expires_in ?? 7200) - 300) * 1000,
  }
  return tokenCache.token
}

/** 小程序 wx.login 的 code 换 openid + session_key */
export async function code2session(code: string) {
  const url = `${WX_API}/sns/jscode2session?appid=${env.WX_APPID}&secret=${env.WX_SECRET}&js_code=${code}&grant_type=authorization_code`
  const res = await fetch(url)
  const data = (await res.json()) as { openid?: string; session_key?: string; errmsg?: string }
  if (!data.openid) throw new Error(`code2session 失败: ${data.errmsg ?? '无效的 code'}`)
  return { openid: data.openid, sessionKey: data.session_key as string }
}

export interface SecCheckResult {
  /** pass=通过 / review=疑似 / risk=违规 / none=未返回 */
  suggest: 'pass' | 'review' | 'risk' | 'none'
  label?: number
}

/**
 * 文本内容安全检测(msgSecCheck v2,需用户 openid)。
 * 用于活码文本内容(标题、文本、网址等)的合规预检。
 */
export async function msgSecCheck(content: string, openid: string): Promise<SecCheckResult> {
  const token = await getAccessToken()
  const url = `${WX_API}/wxa/msg_sec_check?access_token=${token}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: 2, scene: 1, openid, content }),
  })
  const data = (await res.json()) as {
    errcode?: number
    errmsg?: string
    result?: { suggest?: string; label?: number }
  }
  if (data.errcode) throw new Error(`msgSecCheck 失败: ${data.errmsg}`)
  return {
    suggest: (data.result?.suggest ?? 'none') as SecCheckResult['suggest'],
    label: data.result?.label,
  }
}

/**
 * 生成小程序码(带参数, scene 限 32 字符)。返回 PNG Buffer。
 * page 留空用小程序默认页面; check_path=false 允许未发布页面。
 * envVersion: release(正式)|trial(体验版)|develop — 小程序未发布时须用 trial 才能扫开
 */
export async function getWxaCode(
  scene: string,
  page?: string,
  envVersion: 'release' | 'trial' | 'develop' = 'release',
): Promise<Buffer> {
  const token = await getAccessToken()
  const res = await fetch(`${WX_API}/wxa/getwxacodeunlimit?access_token=${token}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      scene: scene.slice(0, 32),
      page,
      check_path: false,
      env_version: envVersion,
      width: 430,
    }),
    signal: AbortSignal.timeout(15000),
  })
  const contentType = res.headers.get('content-type') || ''
  if (!contentType.includes('image')) {
    const err = (await res.json()) as { errmsg?: string }
    throw new Error(`生成小程序码失败: ${err.errmsg ?? res.status}`)
  }
  return Buffer.from(await res.arrayBuffer())
}
