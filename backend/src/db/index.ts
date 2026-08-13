import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { env } from '../env'

fs.mkdirSync(env.DATA_DIR, { recursive: true })

const dbPath = path.join(env.DATA_DIR, 'app.db')
export const db = new DatabaseSync(dbPath)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`)
