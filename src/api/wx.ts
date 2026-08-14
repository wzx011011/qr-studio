import { http } from '@/lib/http'

/** 生成带参数的小程序码(scene=活码 shareCode) */
export async function genWxaCode(scene: string, page?: string) {
  return http<{ dataUrl: string }>('/api/wx/acode', {
    method: 'POST',
    body: JSON.stringify({ scene, page }),
  })
}
