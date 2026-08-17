import type { StyleState } from '@/types/qr'

/**
 * 美化编辑器页(/beautify)与来源页(生成器 / 控制台)之间的 SPA 内交接。
 * 用模块级变量而非路由参数:payload/style 体积大且含 dataURL,不适合塞 URL;
 * sessionStorage 需要额外的读取时机管理,模块变量在返回(history.back)后
 * 来源组件重新挂载时读取即可。
 */
export interface BeautifyHandoff {
  payload: string
  style: StyleState
  /** 编辑已有活码时直接 PATCH;为空则结果交回来源页 */
  codeId?: string
  title?: string
}

let handoff: BeautifyHandoff | null = null
let result: StyleState | null = null

export function setHandoff(h: BeautifyHandoff) {
  handoff = h
}

export function takeHandoff(): BeautifyHandoff | null {
  const h = handoff
  handoff = null
  return h
}

export function setResult(s: StyleState) {
  result = s
}

/** 来源页(生成器)重新挂载时取走编辑结果 */
export function takeResult(): StyleState | null {
  const r = result
  result = null
  return r
}
