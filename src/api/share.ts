import { http } from '@/lib/http'
import type { ContentState, ContentType, StyleState } from '@/types/qr'

export interface ShareData {
  type: ContentType
  title: string | null
  content: ContentState | null
  style: StyleState | null
  fileUrl: string | null
  fileName: string | null
  fileSize: number | null
  scanCount: number
  ownerPlan: string
  brandName: string | null
  hasPass: boolean
  expireAt: number | null
  scanLimit: number | null
  expired: boolean
  limitReached: boolean
}

export async function getShare(code: string) {
  return http<{ code: ShareData }>(`/api/share/${code}`)
}

/** 密码解锁(密码保护的码 → 返回完整内容) */
export async function unlockShare(code: string, pass: string) {
  return http<{ code: ShareData }>(`/api/share/${code}/unlock`, {
    method: 'POST',
    body: JSON.stringify({ pass }),
  })
}

export async function recordScan(code: string) {
  return http<{ scanCount: number }>(`/api/share/${code}/scan`, { method: 'POST' })
}

export async function submitForm(code: string, data: Record<string, unknown>) {
  return http<{ ok: boolean }>(`/api/share/${code}/submit`, { method: 'POST', body: JSON.stringify(data) })
}
