import { createHmac, timingSafeEqual } from 'node:crypto'

const MAX_AGE_SECONDS = 300

function signingKey(secret: string): Buffer {
  return secret.startsWith('whsec_') ? Buffer.from(secret.slice('whsec_'.length), 'base64') : Buffer.from(secret, 'utf8')
}

function digest(secret: string, id: string, timestamp: string, rawBody: string): Buffer {
  return createHmac('sha256', signingKey(secret)).update(`${id}.${timestamp}.${rawBody}`).digest()
}

export function sign(secret: string, id: string, timestamp: string, rawBody: string): string {
  return `v1,${digest(secret, id, timestamp, rawBody).toString('base64')}`
}

/**
 * ตรวจลายเซ็นแบบ Standard Webhooks
 * rawBody ต้องเป็นข้อความดิบที่ได้รับ ห้ามใช้ข้อความที่ผ่าน JSON.parse แล้วแปลงกลับ
 */
export function isSigned(secret: string, headers: Headers, rawBody: string, now = Date.now()): boolean {
  const id = headers.get('webhook-id') ?? ''
  const timestamp = headers.get('webhook-timestamp') ?? ''
  if (!secret || !id || !/^\d+$/.test(timestamp)) return false
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false

  const expected = digest(secret, id, timestamp, rawBody)
  return (headers.get('webhook-signature') ?? '').split(' ').some((part) => {
    if (!part.startsWith('v1,')) return false
    const received = Buffer.from(part.slice('v1,'.length), 'base64')
    return received.length === expected.length && timingSafeEqual(received, expected)
  })
}
