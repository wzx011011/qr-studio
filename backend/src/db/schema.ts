import { db } from './index'

export interface User {
  id: string
  email: string
  passwordHash: string
  name: string
  plan: string
  brandName: string | null
  apiKey: string | null
  createdAt: number
  /** 微信 openid(微信登录用户才有,邮箱注册用户为 null) */
  openid?: string | null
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
  accessPass: string | null
  expireAt: number | null
  scanLimit: number | null
  webhookUrl: string | null
  /** 周期任务频率(当前周期任务): null=普通码, 'daily'=每日, 'weekly'=每周 */
  taskFreq?: string | null
  /** 分区/文件夹名 */
  folder?: string | null
  /** 回收站: 软删除时间(null=正常) */
  deletedAt?: number | null
  /** 置顶(1=置顶,列表最前) */
  pinned?: number
  /** 备注(仅管理用,不下发落地页) */
  note?: string | null
  createdAt: number
  updatedAt: number
}

/** 单次扫码记录(用于统计趋势/设备占比/地域) */
export interface ScanRecord {
  id: string
  codeId: string
  ua: string | null
  ip: string | null
  city: string | null
  createdAt: number
}

/** 码的协作者(多人协作) */
export interface CodeCollaborator {
  codeId: string
  userId: string
  addedAt: number
}

/** 表单码的提交记录 */
export interface FormRecord {
  id: string
  codeId: string
  data: string
  ua: string | null
  ip: string | null
  serial: number | null
  redeemed: number
  /** 审批状态: approved(默认,扫码提交) | pending(小程序添加,待审) | rejected */
  status?: string
  /** 提交人(小程序登录用户 id,「我填写的记录」用;H5 提交为 null) */
  submitter?: string | null
  createdAt: number
}

/** 应用内通知(扫码/表单事件推给码属主,工作台「通知列表」) */
export interface NotificationRow {
  id: string
  userId: string
  kind: string
  title: string
  body: string | null
  refId: string | null
  read: number
  createdAt: number
}

/** 我订阅的码 */
export interface SubscriptionRow {
  userId: string
  codeId: string
  addedAt: number
}

/** 扫码历史(云端同步,按用户隔离) */
export interface ScanHistoryRow {
  id: string
  userId: string
  kind: string
  shareCode: string | null
  title: string | null
  typeLabel: string | null
  text: string | null
  scanCount: number
  fav: number
  createdAt: number
}

/** 检查某列是否存在(用于幂等 ALTER TABLE,SQLite 无 ADD COLUMN IF NOT EXISTS) */
function columnExists(table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  return rows.some((r) => r.name === column)
}

/**
 * 启动时建表(幂等)。
 * 不使用独立迁移工具:结构变更时手动在此追加 ALTER 语句。
 */
export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      brandName TEXT,
      apiKey TEXT,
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
      accessPass TEXT,
      expireAt INTEGER,
      scanLimit INTEGER,
      webhookUrl TEXT,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
      updatedAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_qr_owner ON qr_codes(ownerUserId);

    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      codeId TEXT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
      ua TEXT,
      ip TEXT,
      city TEXT,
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

    CREATE TABLE IF NOT EXISTS code_collaborators (
      codeId TEXT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addedAt INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (codeId, userId)
    );
    CREATE INDEX IF NOT EXISTS idx_collab_user ON code_collaborators(userId);

    CREATE TABLE IF NOT EXISTS scan_history (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      shareCode TEXT,
      title TEXT,
      typeLabel TEXT,
      text TEXT,
      scanCount INTEGER NOT NULL DEFAULT 0,
      fav INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_history_user ON scan_history(userId);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      refId TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_notify_user ON notifications(userId);

    CREATE TABLE IF NOT EXISTS subscriptions (
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      codeId TEXT NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
      addedAt INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (userId, codeId)
    );
    CREATE INDEX IF NOT EXISTS idx_subs_user ON subscriptions(userId);

    CREATE TABLE IF NOT EXISTS style_presets (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      style TEXT NOT NULL,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_style_presets_user ON style_presets(userId);
  `)
  // 老库升级(幂等): users 加 plan / brandName 列
  if (!columnExists('users', 'plan')) db.exec(`ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'`)
  if (!columnExists('users', 'brandName')) db.exec(`ALTER TABLE users ADD COLUMN brandName TEXT`)
  // 老库升级(幂等): qr_codes 加 batchId / serialNo 列(一物一码批量)
  if (!columnExists('qr_codes', 'batchId')) db.exec(`ALTER TABLE qr_codes ADD COLUMN batchId TEXT`)
  if (!columnExists('qr_codes', 'serialNo')) db.exec(`ALTER TABLE qr_codes ADD COLUMN serialNo INTEGER`)
  // 高级控制三件套 + webhook
  if (!columnExists('qr_codes', 'accessPass')) db.exec(`ALTER TABLE qr_codes ADD COLUMN accessPass TEXT`)
  if (!columnExists('qr_codes', 'expireAt')) db.exec(`ALTER TABLE qr_codes ADD COLUMN expireAt INTEGER`)
  if (!columnExists('qr_codes', 'scanLimit')) db.exec(`ALTER TABLE qr_codes ADD COLUMN scanLimit INTEGER`)
  if (!columnExists('qr_codes', 'webhookUrl')) db.exec(`ALTER TABLE qr_codes ADD COLUMN webhookUrl TEXT`)
  // 开放API密钥 / 扫码城市
  if (!columnExists('users', 'apiKey')) db.exec(`ALTER TABLE users ADD COLUMN apiKey TEXT`)
  if (!columnExists('scans', 'city')) db.exec(`ALTER TABLE scans ADD COLUMN city TEXT`)
  // 微信登录:users 表追加 openid 列(幂等;SQLite 无 ADD COLUMN IF NOT EXISTS)
  if (!columnExists('users', 'openid')) {
    db.exec('ALTER TABLE users ADD COLUMN openid TEXT')
  }
  // 小程序工作台:表单记录审批状态 + 提交人 / 周期任务频率
  if (!columnExists('form_records', 'status')) {
    db.exec(`ALTER TABLE form_records ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'`)
  }
  if (!columnExists('form_records', 'submitter')) {
    db.exec('ALTER TABLE form_records ADD COLUMN submitter TEXT')
  }
  if (!columnExists('qr_codes', 'taskFreq')) {
    db.exec(`ALTER TABLE qr_codes ADD COLUMN taskFreq TEXT`)
  }
  // 消息提醒偏好(工作台「微信消息提醒」开关,1=开)
  if (!columnExists('users', 'notifyScan')) {
    db.exec(`ALTER TABLE users ADD COLUMN notifyScan INTEGER NOT NULL DEFAULT 1`)
  }
  if (!columnExists('users', 'notifyRecord')) {
    db.exec(`ALTER TABLE users ADD COLUMN notifyRecord INTEGER NOT NULL DEFAULT 1`)
  }
  // 表单凭证/核销/防重复指纹 + 码分区(文件夹)
  if (!columnExists('form_records', 'ip')) db.exec(`ALTER TABLE form_records ADD COLUMN ip TEXT`)
  if (!columnExists('form_records', 'serial')) db.exec(`ALTER TABLE form_records ADD COLUMN serial INTEGER`)
  if (!columnExists('form_records', 'redeemed')) db.exec(`ALTER TABLE form_records ADD COLUMN redeemed INTEGER NOT NULL DEFAULT 0`)
  if (!columnExists('qr_codes', 'folder')) db.exec(`ALTER TABLE qr_codes ADD COLUMN folder TEXT`)
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_openid ON users(openid) WHERE openid IS NOT NULL',
  )
  // 回收站(软删除) + 置顶 + 备注
  if (!columnExists('qr_codes', 'deletedAt')) db.exec(`ALTER TABLE qr_codes ADD COLUMN deletedAt INTEGER`)
  if (!columnExists('qr_codes', 'pinned')) db.exec(`ALTER TABLE qr_codes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0`)
  if (!columnExists('qr_codes', 'note')) db.exec(`ALTER TABLE qr_codes ADD COLUMN note TEXT`)
  // 操作日志
  db.exec(`
    CREATE TABLE IF NOT EXISTS op_logs (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT,
      detail TEXT,
      createdAt INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_op_logs_user ON op_logs(userId);
  `)
  // 回收站自动清理: 软删除超 30 天的彻底删除(启动时执行)
  db.prepare(`DELETE FROM qr_codes WHERE deletedAt IS NOT NULL AND deletedAt < ?`).run(
    Math.floor(Date.now() / 1000) - 30 * 86400,
  )
}
