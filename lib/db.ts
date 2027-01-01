import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { OrderFields, OrderItem, Payment } from './order.ts'

export type IncomingMessage = {
  eventId: string
  conversationId: string
  platform: string
  senderName: string
  text: string
  /** staff คือแอดมินพิมพ์คำสั่งลัดในแชท */
  kind?: 'customer' | 'staff'
  /** ค่าที่ติดมากับปุ่มบนการ์ดสินค้า */
  payload?: string
}

/** queued และ working คือยังทำไม่เสร็จ, person คือรอคนตอบ, closed คือคนกดว่าดูแลแล้ว */
export type EventStatus = 'queued' | 'working' | 'replied' | 'printed' | 'order' | 'person' | 'closed'
export type EventRow = Required<IncomingMessage> & { status: EventStatus; detail: string; route: string; receivedAt: number }

export type OrderStatus = 'draft' | 'confirmed' | 'cancelled'
export type Order = OrderFields & {
  id: number
  version: number
  conversationId: string
  platform: string
  senderName: string
  sourceText: string
  readBy: 'rules' | 'claude'
  status: OrderStatus
  createdAt: number
  updatedAt: number
  confirmedAt: number | null
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS events (
    eventId TEXT PRIMARY KEY,
    conversationId TEXT NOT NULL,
    platform TEXT NOT NULL,
    senderName TEXT NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    detail TEXT NOT NULL DEFAULT '',
    receivedAt INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS events_status ON events (status, receivedAt);

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL DEFAULT 1,
    conversationId TEXT NOT NULL,
    platform TEXT NOT NULL,
    senderName TEXT NOT NULL,
    sourceText TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    items TEXT NOT NULL,
    payment TEXT NOT NULL,
    readBy TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL,
    confirmedAt INTEGER
  ) STRICT;
  CREATE INDEX IF NOT EXISTS orders_status ON orders (status, updatedAt);
  CREATE INDEX IF NOT EXISTS orders_conversation ON orders (conversationId, status);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS published (
    version INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL,
    publishedAt INTEGER NOT NULL
  ) STRICT;
`

// ฐานข้อมูลจากรุ่นก่อนยังไม่มีคอลัมน์เหล่านี้
const ADDED_COLUMNS = [
  ['events', 'kind', `TEXT NOT NULL DEFAULT 'customer'`],
  ['events', 'payload', `TEXT NOT NULL DEFAULT ''`],
  ['events', 'route', `TEXT NOT NULL DEFAULT ''`],
] as const

export function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  // ในไฟล์มีข้อมูลลูกค้าและ API key ให้เจ้าของเครื่องอ่านได้คนเดียว
  if (file !== ':memory:') chmodSync(file, 0o600)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  db.exec(SCHEMA)
  for (const [table, column, definition] of ADDED_COLUMNS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all()
    if (!columns.some((row) => row.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }
  return db
}

const shared = globalThis as typeof globalThis & { shopDatabase?: DatabaseSync }

export function databaseFile(): string {
  const file = process.env.DATABASE_FILE || 'data/shop.db'
  return file === ':memory:' ? file : path.resolve(/* turbopackIgnore: true */ process.cwd(), file)
}

export function database(): DatabaseSync {
  shared.shopDatabase ??= openDatabase(databaseFile())
  return shared.shopDatabase
}

// ---------- ค่าที่ตั้งไว้ ----------

export function getSetting(db: DatabaseSync, key: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return (row?.value as string | undefined) ?? ''
}

/** ค่าว่างคือการลบ */
export function setSetting(db: DatabaseSync, key: string, value: string): void {
  if (value === '') db.prepare('DELETE FROM settings WHERE key = ?').run(key)
  else {
    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    ).run(key, value)
  }
}

// ---------- ข้อความเข้า ----------

/** คืน false เมื่อเคยรับ event นี้แล้ว */
export function saveEvent(db: DatabaseSync, message: IncomingMessage, now = Date.now()): boolean {
  const result = db
    .prepare(
      `INSERT INTO events (eventId, conversationId, platform, senderName, text, kind, payload, receivedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (eventId) DO NOTHING`,
    )
    .run(
      message.eventId, message.conversationId, message.platform, message.senderName, message.text,
      message.kind ?? 'customer', message.payload ?? '', now,
    )
  return result.changes === 1
}

/** จองงานหนึ่งชิ้น คืน null เมื่อมีคนทำไปแล้ว */
export function claimEvent(db: DatabaseSync, eventId: string): EventRow | null {
  const row = db
    .prepare(`UPDATE events SET status = 'working' WHERE eventId = ? AND status = 'queued' RETURNING *`)
    .get(eventId)
  return (row as EventRow | undefined) ?? null
}

export function finishEvent(db: DatabaseSync, eventId: string, status: EventStatus, detail = '', route = ''): void {
  db.prepare('UPDATE events SET status = ?, detail = ?, route = ? WHERE eventId = ?').run(status, detail, route, eventId)
}

/** เคยส่งเรื่องนี้ในแชทเดียวกันหลังเวลาที่กำหนดไหม ใช้กันลูกค้ากดดูสินค้ารัว */
export function repliedSince(db: DatabaseSync, conversationId: string, route: string, since: number): boolean {
  return (
    db
      .prepare(
        `SELECT 1 FROM events WHERE conversationId = ? AND route = ? AND kind = 'customer'
           AND status IN ('replied', 'printed') AND receivedAt >= ? LIMIT 1`,
      )
      .get(conversationId, route, since) !== undefined
  )
}

export function listReplied(db: DatabaseSync, limit = 10): EventRow[] {
  return db
    .prepare(`SELECT * FROM events WHERE status IN ('replied', 'printed') AND text <> '' ORDER BY receivedAt DESC LIMIT ?`)
    .all(limit) as unknown as EventRow[]
}

export function getEvent(db: DatabaseSync, eventId: string): EventRow | null {
  return (db.prepare('SELECT * FROM events WHERE eventId = ?').get(eventId) as EventRow | undefined) ?? null
}

/** งานที่ค้างเพราะแอปปิดกลางคัน คืนรายการที่ยังใหม่พอให้ทำต่อ ที่เก่ากว่านั้นส่งให้คน */
export function recoverEvents(db: DatabaseSync, maxAgeMs: number, now = Date.now()): string[] {
  db.prepare(
    `UPDATE events SET status = 'person', detail = 'แอปปิดอยู่ตอนข้อความเข้า บอทจึงไม่ได้ตอบ'
     WHERE status IN ('queued', 'working') AND receivedAt < ?`,
  ).run(now - maxAgeMs)
  db.exec(`UPDATE events SET status = 'queued' WHERE status = 'working'`)
  return db
    .prepare(`SELECT eventId FROM events WHERE status = 'queued' ORDER BY receivedAt`)
    .all()
    .map((row) => row.eventId as string)
}

/** ลบข้อความเก่าออก เก็บไว้แค่ event id สำหรับกันข้อความซ้ำ */
export function forgetOldMessages(db: DatabaseSync, maxAgeMs: number, now = Date.now()): void {
  db.prepare(
    `UPDATE events SET text = '', senderName = '', detail = ''
     WHERE receivedAt < ? AND status NOT IN ('queued', 'working') AND text <> ''`,
  ).run(now - maxAgeMs)
}

export function closeEvent(db: DatabaseSync, eventId: string): void {
  db.prepare(`UPDATE events SET status = 'closed' WHERE eventId = ? AND status = 'person'`).run(eventId)
}

export function listForPerson(db: DatabaseSync, limit = 20): EventRow[] {
  return db
    .prepare(`SELECT * FROM events WHERE status = 'person' ORDER BY receivedAt DESC LIMIT ?`)
    .all(limit) as unknown as EventRow[]
}

/** จำนวนทั้งหมดของแต่ละแท็บในหน้าออเดอร์ */
export function countWork(db: DatabaseSync): { drafts: number; waiting: number; confirmed: number } {
  const row = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM orders WHERE status = 'draft') AS drafts,
              (SELECT COUNT(*) FROM events WHERE status = 'person') AS waiting,
              (SELECT COUNT(*) FROM orders WHERE status = 'confirmed') AS confirmed`,
    )
    .get()
  return row as { drafts: number; waiting: number; confirmed: number }
}

// ---------- ออเดอร์ ----------

function toOrder(row: Record<string, unknown>): Order {
  return { ...(row as unknown as Order), items: JSON.parse(row.items as string) as OrderItem[] }
}

export function createOrder(
  db: DatabaseSync,
  message: IncomingMessage,
  fields: OrderFields,
  readBy: Order['readBy'],
  now = Date.now(),
): number {
  const result = db
    .prepare(
      `INSERT INTO orders (conversationId, platform, senderName, sourceText, name, phone, address, items, payment, readBy, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.conversationId, message.platform, message.senderName, message.text,
      fields.name, fields.phone, fields.address, JSON.stringify(fields.items), fields.payment,
      readBy, now, now,
    )
  return Number(result.lastInsertRowid)
}

/**
 * บันทึกเฉพาะเมื่อ version ยังตรงกับที่เห็น คืน false เมื่อมีคนหรือข้อความใหม่แก้ไปก่อน
 * แก้ได้เฉพาะออเดอร์ที่ยังเป็นร่าง
 */
export function updateDraft(
  db: DatabaseSync,
  id: number,
  version: number,
  change: OrderFields & { sourceText?: string; readBy?: Order['readBy']; status?: OrderStatus },
  now = Date.now(),
): boolean {
  const status = change.status ?? 'draft'
  const result = db
    .prepare(
      `UPDATE orders SET name = ?, phone = ?, address = ?, items = ?, payment = ?,
         sourceText = COALESCE(?, sourceText), readBy = COALESCE(?, readBy),
         status = ?, confirmedAt = ?, updatedAt = ?, version = version + 1
       WHERE id = ? AND version = ? AND status = 'draft'`,
    )
    .run(
      change.name, change.phone, change.address, JSON.stringify(change.items), change.payment satisfies Payment,
      change.sourceText ?? null, change.readBy ?? null,
      status, status === 'confirmed' ? now : null, now, id, version,
    )
  return result.changes === 1
}

/** ดึงออเดอร์ที่ยืนยันแล้วกลับมาแก้ */
export function reopenOrder(db: DatabaseSync, id: number, now = Date.now()): void {
  db.prepare(
    `UPDATE orders SET status = 'draft', confirmedAt = NULL, updatedAt = ?, version = version + 1
     WHERE id = ? AND status = 'confirmed'`,
  ).run(now, id)
}

export function getOrder(db: DatabaseSync, id: number): Order | null {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id)
  return row ? toOrder(row) : null
}

export function findOpenDraft(db: DatabaseSync, conversationId: string, since: number): Order | null {
  const row = db
    .prepare(
      `SELECT * FROM orders WHERE conversationId = ? AND status = 'draft' AND updatedAt >= ? ORDER BY id DESC LIMIT 1`,
    )
    .get(conversationId, since)
  return row ? toOrder(row) : null
}

export function listOrders(db: DatabaseSync, status: OrderStatus, limit = -1): Order[] {
  const column = status === 'confirmed' ? 'confirmedAt' : 'createdAt'
  return db
    .prepare(`SELECT * FROM orders WHERE status = ? ORDER BY ${column} DESC, id DESC LIMIT ?`)
    .all(status, limit)
    .map(toOrder)
}
