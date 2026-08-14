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
