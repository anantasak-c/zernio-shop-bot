import type { DatabaseSync } from 'node:sqlite'
import { saveEvent } from './db.ts'
import { isSigned } from './signature.ts'

const MAX_BODY_LENGTH = 256 * 1024

type MessageEvent = {
  id?: string
  type?: string
  dataTruncated?: boolean
  test?: boolean
  data?: {
    metadata?: { standby?: boolean }
    sender?: { name?: string | null }
    object?: {
      conversationId?: string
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

  if (event.type !== 'message.received') return ignore('ไม่ใช่ message.received')
  if (event.test) return ignore('ข้อความทดสอบจาก Zernio')
  const message = event.data?.object
  if (!message?.conversationId) return reject(400, 'ไม่มี conversationId')
  if (message.direction === 'outgoing') return ignore('ข้อความขาออก')
  if (event.data?.metadata?.standby === true) return ignore('แอปอื่นดูแลแชตนี้อยู่')

  const isNew = saveEvent(
    db,
    {
      eventId,
      conversationId: message.conversationId,
      platform: message.platform ?? '',
      senderName: message.senderName ?? event.data?.sender?.name ?? '',
      text: message.message ?? '',
    },
    now,
  )
  return isNew
    ? { httpStatus: 200, outcome: 'accepted', reason: '', eventId }
    : { httpStatus: 200, outcome: 'duplicate', reason: 'เคยรับแล้ว', eventId }
}
