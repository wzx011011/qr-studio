import { http } from '@/lib/http'

export interface UploadResult {
  fileUrl: string
  fileName: string
  fileSize: number
}

export async function uploadFile(file: File) {
  const fd = new FormData()
  fd.append('file', file)
  return http<UploadResult>('/api/upload', { method: 'POST', body: fd })
}
