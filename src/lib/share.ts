/** 拼接活码公开访问 URL(扫码后落地的页面) */
export function getShareUrl(shareCode: string): string {
  return `${window.location.origin}/share/${shareCode}`
}

/** 把字节数格式化为人类可读 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
