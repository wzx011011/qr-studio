import { customAlphabet } from 'nanoid'

// 去掉易混字符(0/O, 1/l/I 等)的 base62 字母表
const alphabet = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'

/** 8 位活码短码,用于 /share/:code */
export const generateShareCode = customAlphabet(alphabet, 8)

/** 16 位主键 ID */
export const generateId = customAlphabet(alphabet, 16)

/** 40 位开放 API Key */
export const generateApiKey = customAlphabet(alphabet, 40)

/** 生成唯一的磁盘文件名(保留原扩展名) */
export function generateFileName(original: string): string {
  const ext = original.includes('.') ? original.slice(original.lastIndexOf('.')) : ''
  return generateId() + ext.toLowerCase()
}
