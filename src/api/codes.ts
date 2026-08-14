import { http } from '@/lib/http'
import { getToken } from '@/lib/token'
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
  batchId: string | null
  serialNo: number | null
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

export interface BatchItem {
  title?: string
  content: string
}
export interface BulkCreateInput {
  type: 'text' | 'url'
  items: BatchItem[]
  style?: StyleState
  batchName?: string
}
export interface BulkCreatedCode {
  id: string
  shareCode: string
  serialNo: number
  title: string | null
}
export interface BulkCreateResult {
  batchId: string
  batchName: string | null
  count: number
  codes: BulkCreatedCode[]
}

export async function bulkCreateCodes(v: BulkCreateInput) {
  return http<BulkCreateResult>('/api/codes/batch', {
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

export interface StatsData {
  total: number
  daily: { d: string; c: number }[]
  device: { mobile: number; pc: number }
}

export async function getStats(id: string) {
  return http<StatsData>(`/api/codes/${id}/stats`)
}

export interface FormRecord {
  id: string
  data: Record<string, unknown>
  ua: string | null
  createdAt: number
}

export async function getRecords(id: string) {
  return http<{ records: FormRecord[] }>(`/api/codes/${id}/records`)
}

/** 导出表单记录为 CSV(带 token 的 blob 下载) */
export async function exportRecordsCsv(id: string): Promise<Blob> {
  const token = getToken()
  const res = await fetch(`/api/codes/${id}/records/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error('导出失败')
  return res.blob()
}
