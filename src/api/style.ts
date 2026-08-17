import { http } from '@/lib/http'
import type { StyleState } from '@/types/qr'

/** 保存到账号的美化样式(草料「样式存账号复用」) */
export interface StylePresetRecord {
  id: string
  name: string
  style: Partial<StyleState>
  createdAt: number
}

export async function listStylePresets() {
  return http<{ presets: StylePresetRecord[] }>('/api/style-presets')
}

export async function saveStylePreset(name: string, style: StyleState) {
  return http<{ preset: StylePresetRecord }>('/api/style-presets', {
    method: 'POST',
    body: JSON.stringify({ name, style }),
  })
}

export async function deleteStylePreset(id: string) {
  return http<{ ok: boolean }>(`/api/style-presets/${id}`, { method: 'DELETE' })
}
