import { setToken } from './token'

const BASE = (import.meta.env.VITE_API_BASE_URL as string) ?? ''

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 统一 fetch 封装:自动携带 token、JSON 序列化、错误归一化 */
export async function http<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers = new Headers(opts.headers)
  const token = localStorage.getItem('qr-studio-token')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const isForm = opts.body instanceof FormData
  if (opts.body && !isForm && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let res: Response
  try {
    res = await fetch(BASE + path, { ...opts, headers })
  } catch {
    throw new ApiError(0, '网络错误,请检查连接')
  }

  const text = await res.text()
  const data = text ? JSON.parse(text) : null

  if (!res.ok) {
    if (res.status === 401) setToken(null) // token 失效,清掉
    const msg = (data && (data.error || data.message)) || `请求失败 (${res.status})`
    throw new ApiError(res.status, msg)
  }
  return data as T
}
