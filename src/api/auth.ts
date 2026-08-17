import { http } from '@/lib/http'

export interface AuthUser {
  id: string
  email: string
  name: string
  plan: string
  brandName: string | null
}

export async function register(v: { email: string; password: string; name: string }) {
  return http<{ user: AuthUser; token: string }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(v),
  })
}

export async function login(v: { email: string; password: string }) {
  return http<{ user: AuthUser; token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(v),
  })
}

export async function fetchMe() {
  return http<{ user: AuthUser }>('/api/auth/me')
}

/** 获取/生成 API Key(regenerate=true 重置) */
export async function getApiKey(regenerate = false) {
  return http<{ apiKey: string }>('/api/auth/apikey', {
    method: 'POST',
    body: JSON.stringify({ regenerate }),
  })
}

/** 更新品牌名(白标, 付费功能) */
export async function updateProfile(brandName: string | null) {
  return http<{ ok: boolean }>('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({ brandName }),
  })
}

// ==== 微信扫码登录(网页侧) ====
export async function createWebLoginTicket() {
  return http<{ ticket: string; qrDataUrl: string }>('/api/auth/web-login-ticket', { method: 'POST' })
}

export type WebLoginPoll =
  | { status: 'pending' }
  | { status: 'ok'; user: AuthUser; token: string }

export async function pollWebLoginTicket(ticket: string) {
  return http<WebLoginPoll>(`/api/auth/web-login-ticket/${ticket}`)
}
