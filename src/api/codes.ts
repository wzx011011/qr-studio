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
  hasPass: boolean
  expireAt: number | null
  scanLimit: number | null
  webhookUrl: string | null
  taskFreq: string | null
  folder: string | null
  pinned?: number
  note?: string | null
  isOwner?: boolean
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
  accessPass?: string | null
  expireAt?: number | null
  scanLimit?: number | null
  webhookUrl?: string | null
  taskFreq?: string | null
  folder?: string | null
  /** 置顶(1=列表最前) */
  pinned?: number
  /** 备注(仅管理用) */
  note?: string | null
}

export interface ListCodesQuery {
  q?: string
  type?: string
  folder?: string
  batch?: string
  sort?: 'newest' | 'oldest' | 'scans' | 'scans_asc' | 'title'
  page?: number
  pageSize?: number
  /** true=只看回收站 */
  trash?: boolean
}

export async function listCodes(query: ListCodesQuery = {}) {
  const qs = new URLSearchParams()
  if (query.q?.trim()) qs.set('q', query.q.trim())
  if (query.type) qs.set('type', query.type)
  if (query.folder) qs.set('folder', query.folder)
  if (query.batch) qs.set('batch', query.batch)
  if (query.sort) qs.set('sort', query.sort)
  if (query.page) qs.set('page', String(query.page))
  if (query.pageSize) qs.set('pageSize', String(query.pageSize))
  if (query.trash) qs.set('trash', '1')
  const s = qs.toString()
  return http<{ codes: QrRecord[]; total: number; page: number; pageSize: number }>(`/api/codes${s ? `?${s}` : ''}`)
}

/** 批量操作: 移动分区 / 删除(删除仅属主) */
export async function batchOps(ids: string[], action: 'move' | 'delete', folder?: string | null) {
  return http<{ ok: boolean; affected: number }>('/api/codes/batch-ops', {
    method: 'POST',
    body: JSON.stringify({ ids, action, folder: folder ?? null }),
  })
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
  uniqueVisitors?: number
  from?: number
  to?: number
  daily: { d: string; c: number }[]
  device: { mobile: number; pc: number }
  cities: { city: string; c: number }[]
  details?: { at: number; city: string | null; device: string }[]
}

export async function getStats(id: string, range?: { from?: string; to?: string }) {
  const qs = new URLSearchParams()
  if (range?.from) qs.set('from', range.from)
  if (range?.to) qs.set('to', range.to)
  const s = qs.toString()
  return http<StatsData>(`/api/codes/${id}/stats${s ? `?${s}` : ''}`)
}

/** 扫码明细导出 CSV(带 token 的 blob 下载) */
export async function exportScansCsv(id: string, range?: { from?: string; to?: string }): Promise<Blob> {
  const token = getToken()
  const qs = new URLSearchParams()
  if (range?.from) qs.set('from', range.from)
  if (range?.to) qs.set('to', range.to)
  const s = qs.toString()
  const res = await fetch(`/api/codes/${id}/scans/export${s ? `?${s}` : ''}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error('导出失败')
  return res.blob()
}

/** 回收站恢复 */
export async function restoreCode(id: string) {
  return http<{ ok: boolean }>(`/api/codes/${id}/restore`, { method: 'POST' })
}

export interface OpLog {
  action: string
  target: string | null
  detail: string | null
  createdAt: number
}

export async function getOpLogs() {
  return http<{ logs: OpLog[] }>('/api/codes/op-logs')
}

export interface FormRecord {
  id: string
  data: Record<string, unknown>
  ua: string | null
  serial: number | null
  redeemed: number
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

// ==== 协作者(多人协作) ====
export interface Collaborator {
  id: string
  email: string
  name: string
}

export async function listCollaborators(id: string) {
  return http<{ collaborators: Collaborator[] }>(`/api/codes/${id}/collaborators`)
}

export async function addCollaborator(id: string, email: string) {
  return http<{ ok: boolean }>(`/api/codes/${id}/collaborators`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function removeCollaborator(id: string, uid: string) {
  return http<{ ok: boolean }>(`/api/codes/${id}/collaborators/${uid}`, { method: 'DELETE' })
}

/** 凭证核销 */
export async function redeemRecord(id: string, rid: string) {
  return http<{ ok: boolean; serial: number | null }>(`/api/codes/${id}/records/${rid}/redeem`, { method: 'POST' })
}

/** 上传二维码图片解码(美化器「已有码再美化」) */
export async function decodeImage(imageBase64: string) {
  return http<{ text: string }>('/api/codes/decode', {
    method: 'POST',
    body: JSON.stringify({ imageBase64 }),
  })
}

// ==== 批次管理(一物一码子码在线表格) ====

export interface BatchInfo {
  batchId: string
  count: number
  createdAt: number
  name: string | null
}

export async function listBatches() {
  return http<{ batches: BatchInfo[] }>('/api/codes/batches')
}

export interface BatchChildCode {
  id: string
  serialNo: number | null
  shareCode: string
  title: string | null
  content: string
}

export async function getBatchCodes(batchId: string) {
  return http<{ codes: BatchChildCode[] }>(`/api/codes/batches/${batchId}`)
}

export async function updateBatchCodes(
  batchId: string,
  updates: { id: string; title?: string; content?: string }[],
) {
  return http<{ ok: boolean; affected: number }>(`/api/codes/batches/${batchId}/update`, {
    method: 'POST',
    body: JSON.stringify({ updates }),
  })
}
