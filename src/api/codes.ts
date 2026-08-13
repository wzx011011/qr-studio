import { http } from '@/lib/http'
import type { ContentState, ContentType, StyleState } from '@/types/qr'

export interface QrRecord {
  id: string
  type: ContentType
  shareCode: string
  title: string | null
  content: ContentState | null
  style: StyleState | null
  fileUrl: string | null
  fileName: string | null
  fileSize: number | null
  scanCount: number
  createdAt: number
  updatedAt: number
}

export interface CreateCodeInput {
  type: ContentType
  title?: string
  content?: ContentState
  style?: StyleState
  fileUrl?: string
  fileName?: string
  fileSize?: number
}

export async function listCodes() {
  return http<{ codes: QrRecord[] }>('/api/codes')
}

export async function createCode(v: CreateCodeInput) {
  return http<{ code: QrRecord }>('/api/codes', {
    method: 'POST',
    body: JSON.stringify(v),
  })
}

export async function updateCode(id: string, v: Partial<CreateCodeInput>) {
  return http<{ code: QrRecord }>(`/api/codes/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(v),
  })
}

export async function deleteCode(id: string) {
  return http<{ ok: boolean }>(`/api/codes/${id}`, { method: 'DELETE' })
}
