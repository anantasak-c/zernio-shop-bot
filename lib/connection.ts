import type { DatabaseSync } from 'node:sqlite'
import { getSetting, setSetting } from './db.ts'
import { apiBase, deleteWebhook, listPages, saveWebhook, testWebhook, type Hook, type Page } from './zernio.ts'

/** ค่าการเชื่อมต่อ ค่าใน .env มาก่อนค่าที่ตั้งในหน้าเว็บ */
export type Connection = {
  apiKey: string
  keyFromEnv: boolean
  secret: string
  webhookId: string
  page: { id: string; name: string; platform: string } | null
  /** รายชื่อเพจจากการโหลดครั้งล่าสุด */
  pages: Page[]
  publicUrl: string
  /** false คือบอทคิดคำตอบให้ดูแต่ไม่ส่งหาลูกค้า */
  live: boolean
  lastTestAt: number
  lastMessageAt: number
}

export function getConnection(db: DatabaseSync): Connection {
  const envKey = process.env.ZERNIO_API_KEY ?? ''
  const live = getSetting(db, 'live')
  const page = getSetting(db, 'page')
  const pages = getSetting(db, 'pages')
  return {
    apiKey: envKey || getSetting(db, 'apiKey'),
    keyFromEnv: envKey !== '',
    secret: process.env.ZERNIO_WEBHOOK_SECRET || getSetting(db, 'webhookSecret'),
    webhookId: getSetting(db, 'webhookId'),
    page: page ? (JSON.parse(page) as Connection['page']) : null,
    pages: pages ? (JSON.parse(pages) as Page[]) : [],
    publicUrl: getSetting(db, 'publicUrl') || (process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? '').replace(/\/+$/, ''),
    // คนที่ใส่ key ใน .env ตามรุ่นก่อน บอทต้องตอบต่อได้โดยไม่ต้องเปิดสวิตช์ใหม่
    live: live ? live === 'on' : envKey !== '',
    lastTestAt: Number(getSetting(db, 'lastTestAt')),
    lastMessageAt: Number(getSetting(db, 'lastMessageAt')),
  }
}

export class ConnectionError extends Error {}

/** ต่อกับ Zernio จำลองใน scripts/fake-zernio.ts อยู่ จึงใช้ที่อยู่ในเครื่องได้ */
export const isPretending = () => apiBase().startsWith('http://127.0.0.1')

const LOCAL_HOST = /^(?:localhost|.*\.local|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[)/

/** Zernio เรียกได้เฉพาะที่อยู่ https ที่เปิดจากอินเทอร์เน็ต */
export function checkPublicUrl(text: string): string {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    throw new ConnectionError('ที่อยู่เว็บไม่ถูกต้อง ต้องขึ้นต้นด้วย https://')
  }
  if (!isPretending()) {
    if (LOCAL_HOST.test(url.hostname)) {
      throw new ConnectionError('แอปยังเปิดอยู่ในเครื่องของคุณ Zernio จึงเรียกไม่ถึง เอาแอปขึ้นเว็บก่อนแล้วเปิดหน้านี้จากที่อยู่ใหม่')
    }
    if (url.protocol !== 'https:') throw new ConnectionError('ที่อยู่เว็บต้องเป็น https:// เท่านั้น')
  }
  return url.origin
}

/** ตรวจ key กับ Zernio ก่อนเก็บ key ที่ใช้ไม่ได้จะไม่ถูกบันทึก */
export async function saveKey(db: DatabaseSync, apiKey: string): Promise<Page[]> {
  const key = apiKey.trim()
  if (!key) throw new ConnectionError('วาง API key ก่อน')
  if (/\s/.test(key) || !/^[\x21-\x7e]+$/.test(key)) throw new ConnectionError('API key มีช่องว่างหรือตัวอักษรอื่นติดมา คัดลอกใหม่เฉพาะตัว key')
  const pages = await listPages(key)
  setSetting(db, 'apiKey', key)
  setSetting(db, 'pages', JSON.stringify(pages))
  return pages
}

export async function reloadPages(db: DatabaseSync): Promise<void> {
  const { apiKey } = getConnection(db)
  if (!apiKey) throw new ConnectionError('วาง API key ก่อน')
  setSetting(db, 'pages', JSON.stringify(await listPages(apiKey)))
}

export async function connectPage(db: DatabaseSync, pageId: string, publicUrl: string): Promise<void> {
  const connection = getConnection(db)
  if (!connection.apiKey) throw new ConnectionError('วาง API key ก่อน')
  const origin = checkPublicUrl(publicUrl)
  const pages = await listPages(connection.apiKey)
  setSetting(db, 'pages', JSON.stringify(pages))
  const page = pages.find((candidate) => candidate.id === pageId)
  if (!page) throw new ConnectionError('เลือกเพจก่อน')
  if (!page.ready) throw new ConnectionError(`เพจ "${page.name}" หลุดจาก Zernio อยู่ เชื่อมเพจใน Zernio ใหม่แล้วกดโหลดรายชื่ออีกครั้ง`)

  const current: Hook | null = connection.webhookId ? { id: connection.webhookId, secret: getSetting(db, 'webhookSecret') } : null
  const hook = await saveWebhook(connection.apiKey, `${origin}/api/zernio`, page.id, current)
  setSetting(db, 'webhookId', hook.id)
  setSetting(db, 'webhookSecret', hook.secret)
  setSetting(db, 'publicUrl', origin)
  setSetting(db, 'page', JSON.stringify({ id: page.id, name: page.name, platform: page.platform }))
  setSetting(db, 'lastTestAt', '')
  // ย้ายเพจแล้วต้องเปิดสวิตช์ใหม่เสมอ กันบอทตอบในเพจที่ยังไม่ได้ลอง
  if (connection.page?.id !== page.id) {
    setSetting(db, 'live', 'off')
    setSetting(db, 'lastMessageAt', '')
  }
  await testWebhook(connection.apiKey, hook.id)
}

export async function sendTest(db: DatabaseSync): Promise<void> {
  const { apiKey, webhookId } = getConnection(db)
  if (!apiKey || !webhookId) throw new ConnectionError('เชื่อมเพจก่อน')
  setSetting(db, 'lastTestAt', '')
  await testWebhook(apiKey, webhookId)
}

export function setLive(db: DatabaseSync, live: boolean): void {
  const connection = getConnection(db)
  if (live && !connection.apiKey) throw new ConnectionError('เชื่อมเพจก่อนเปิดให้บอทตอบ')
  setSetting(db, 'live', live ? 'on' : 'off')
}

const CONNECTION_KEYS = ['apiKey', 'pages', 'webhookId', 'webhookSecret', 'page', 'publicUrl', 'live', 'lastTestAt', 'lastMessageAt']

/** ลบ webhook ที่ Zernio ก่อน ถ้าลบไม่ได้จะเก็บค่าไว้ให้ลองใหม่ */
export async function disconnect(db: DatabaseSync): Promise<void> {
  const { apiKey, webhookId } = getConnection(db)
  if (apiKey && webhookId) await deleteWebhook(apiKey, webhookId)
  for (const key of CONNECTION_KEYS) setSetting(db, key, '')
}
