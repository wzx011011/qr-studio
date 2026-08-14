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
  aiReady?: boolean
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
  return http<{ ok: boolean; serial?: number }>(`/api/share/${code}/submit`, { method: 'POST', body: JSON.stringify(data) })
}

/** 落地页「最近记录」(动态档案, 仅 owner 开放时可用) */
export interface PublicRecord {
  serial: number | null
  createdAt: number
  summary: string
}
export async function getPublicRecords(code: string) {
  return http<{ records: PublicRecord[] }>(`/api/share/${code}/records`)
}

/** AI 解读: 就码内容提问 */
export async function askAi(code: string, question: string) {
  return http<{ answer: string }>(`/api/share/${code}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  })
}

/** AI 帮填表单 */
export async function aiFill(code: string, hint?: string) {
  return http<{ values: Record<string, string> }>(`/api/share/${code}/aifill`, {
    method: 'POST',
    body: JSON.stringify({ hint }),
  })
}
