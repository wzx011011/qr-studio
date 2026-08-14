import crypto from 'node:crypto'

/**
 * 密码哈希:使用 Node 内置 scrypt,无需第三方依赖。
 * 存储格式: scrypt$<saltHex>$<hashHex>
 */
const SCRYPT_KEYLEN = 64
const SCRYPT_N = 16384

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N })
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split('$')
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false
  const salt = Buffer.from(saltHex, 'hex')
  const expected = Buffer.from(hashHex, 'hex')
  const computed = crypto.scryptSync(password, salt, expected.length, { N: SCRYPT_N })
  // 长度不一致直接失败,避免 timingSafeEqual 抛错
  if (computed.length !== expected.length) return false
  return crypto.timingSafeEqual(computed, expected)
}

/** 去掉敏感字段后的用户视图 */
export function publicUser(u: { id: string; email: string; name: string; plan: string; brandName: string | null }) {
  return { id: u.id, email: u.email, name: u.name, plan: u.plan, brandName: u.brandName }
}
