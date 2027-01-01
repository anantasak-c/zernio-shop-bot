import type { DatabaseSync } from 'node:sqlite'
import { getSetting, saveEvent, setSetting } from './db.ts'
import { findShortcut } from './decide.ts'
import { getPublished } from './shop.ts'
import { isSigned } from './signature.ts'

const MAX_BODY_LENGTH = 256 * 1024

type MessageEvent = {
  id?: string
  type?: string
  dataTruncated?: boolean
  test?: boolean
  data?: {
    metadata?: { standby?: boolean; postbackPayload?: string | null; quickReplyPayload?: string | null }
    sender?: { name?: string | null }
    object?: {
      conversationId?: string
      accountId?: string
      sentVia?: string | null
      direction?: string
      platform?: string
      message?: string | null
      senderName?: string | null
    }
  }
}

export type WebhookResult = {
  httpStatus: number
  outcome: 'accepted' | 'duplicate' | 'ignored' | 'rejected'
  reason: string
  eventId?: string
}

/** ตรวจและเก็บข้อความเข้า ยังไม่ตอบลูกค้าในขั้นนี้ เพราะต้องตอบ Zernio ภายใน 5 วินาที */
export function receiveWebhook(
  db: DatabaseSync,
  secret: string,
  headers: Headers,
  rawBody: string,
  now = Date.now(),
): WebhookResult {
  const reject = (httpStatus: number, reason: string): WebhookResult => ({ httpStatus, outcome: 'rejected', reason })
  const ignore = (reason: string): WebhookResult => ({ httpStatus: 200, outcome: 'ignored', reason })

  // 503 ทำให้ Zernio ส่งมาใหม่ภายหลัง ข้อความจึงไม่หายระหว่างตั้งค่า
  if (!secret) return reject(503, 'ยังไม่ได้ตั้ง ZERNIO_WEBHOOK_SECRET')
  if (rawBody.length > MAX_BODY_LENGTH) return reject(413, 'ข้อมูลใหญ่เกินไป')
  if (!isSigned(secret, headers, rawBody, now)) return reject(400, 'ลายเซ็นไม่ถูกต้องหรือหมดเวลา')

  let event: MessageEvent
  try {
    event = JSON.parse(rawBody) as MessageEvent
  } catch {
    return reject(400, 'อ่าน JSON ไม่ได้')
  }
  const eventId = headers.get('webhook-id')!
  if (event.id !== eventId) return reject(400, 'event id ไม่ตรงกับ header')

  if (event.test || event.type === 'webhook.test') {
    setSetting(db, 'lastTestAt', String(now))
    return ignore('ข้อความทดสอบจาก Zernio')
  }
  if (event.type !== 'message.received' && event.type !== 'message.sent') return ignore('ไม่ใช่ข้อความในแชท')
  const message = event.data?.object
  if (!message?.conversationId) return reject(400, 'ไม่มี conversationId')
  const page = getSetting(db, 'page')
  if (page && message.accountId && message.accountId !== (JSON.parse(page) as { id: string }).id) return ignore('มาจากเพจอื่น')

  const fromStaff = event.type === 'message.sent'
  if (fromStaff) {
    // ข้อความที่บอทส่งเองมี sentVia เป็น api ส่วนข้อความอื่นของแอดมินไม่ถูกเก็บ
    if (message.sentVia === 'api') return ignore('ข้อความที่ส่งผ่าน API')
    const content = getPublished(db)?.content
    if (!content || !findShortcut(content, message.message ?? '')) return ignore('แอดมินคุยกับลูกค้า ไม่ใช่คำสั่งลัด')
  } else {
    if (message.direction === 'outgoing') return ignore('ข้อความขาออก')
    if (event.data?.metadata?.standby === true) return ignore('แอปอื่นดูแลแชทนี้อยู่')
    setSetting(db, 'lastMessageAt', String(now))
  }

  const isNew = saveEvent(
    db,
    {
      eventId,
      conversationId: message.conversationId,
      platform: message.platform ?? '',
      senderName: message.senderName ?? event.data?.sender?.name ?? '',
      text: message.message ?? '',
      kind: fromStaff ? 'staff' : 'customer',
      payload: event.data?.metadata?.postbackPayload ?? event.data?.metadata?.quickReplyPayload ?? '',
    },
    now,
  )
  return isNew
    ? { httpStatus: 200, outcome: 'accepted', reason: '', eventId }
    : { httpStatus: 200, outcome: 'duplicate', reason: 'เคยรับแล้ว', eventId }
}
