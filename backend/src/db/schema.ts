import { db } from './index'

export interface User {
  id: string
  email: string
  passwordHash: string
  name: string
  plan: string
  brandName: string | null
  createdAt: number
}

export interface QrCode {
  id: string
  ownerUserId: string
  shareCode: string
  type: string
  title: string | null
  content: string | null
  style: string | null
  fileUrl: string | null
  fileName: string | null
  fileSize: number | null
  scanCount: number
  batchId: string | null
  serialNo: number | null
  createdAt: number
  updatedAt: number
}

/** 单次扫码记录(用于统计趋势/设备占比) */
export interface ScanRecord {
  id: string
  codeId: string
  ua: string | null
  ip: string | null
  createdAt: number
}

/** 表单码的提交记录 */
export interface FormRecord {
  id: string
  codeId: string
  data: string
  ua: string | null
  createdAt: number
}

/**
 * 启动时建表(幂等)。
 * 不使用独立迁移工具:结构变更时手动在此追加 ALTER 语句。
 */
function columnExists(table: string, col: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  return rows.some((r) => r.name === col)
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      brandName TEXT,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS qr_codes (
      id TEXT PRIMARY KEY,
      ownerUserId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shareCode TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      title TEXT,
      content TEXT,
      style TEXT,
      fileUrl TEXT,
      fileName TEXT,
      fileSize INTEGER,
      scanCount INTEGER NOT NULL DEFAULT 0,
      batchId TEXT,
      serialNo INTEGER,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
      updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_qr_owner ON qr_codes(ownerUserId);

    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      codeId TEXT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
      ua TEXT,
      ip TEXT,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_scans_code ON scans(codeId);
    CREATE INDEX IF NOT EXISTS idx_scans_time ON scans(createdAt);

    CREATE TABLE IF NOT EXISTS form_records (
      id TEXT PRIMARY KEY,
      codeId TEXT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      ua TEXT,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_records_code ON form_records(codeId);
  `)
  // 老库升级(幂等): users 加 plan / brandName 列
  if (!columnExists('users', 'plan')) db.exec(`ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'`)
  if (!columnExists('users', 'brandName')) db.exec(`ALTER TABLE users ADD COLUMN brandName TEXT`)
  // 老库升级(幂等): qr_codes 加 batchId / serialNo 列(一物一码批量)
  if (!columnExists('qr_codes', 'batchId')) db.exec(`ALTER TABLE qr_codes ADD COLUMN batchId TEXT`)
  if (!columnExists('qr_codes', 'serialNo')) db.exec(`ALTER TABLE qr_codes ADD COLUMN serialNo INTEGER`)
}
