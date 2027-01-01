import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { getEvent, openDatabase } from '../lib/db.ts'
import { sign } from '../lib/signature.ts'
import { receiveWebhook } from '../lib/webhook.ts'

const SECRET = `whsec_${randomBytes(32).toString('base64')}`
const NOW = Date.parse('2026-12-30T09:00:00Z')

type Overrides = {
  id?: string
  type?: string
  direction?: string
  standby?: boolean
  test?: boolean
  sentAt?: number
  secret?: string
  tamper?: (body: string) => string
}

function send(db: ReturnType<typeof openDatabase>, overrides: Overrides = {}) {
  const id = overrides.id ?? 'evt_1'
  const signedBody = JSON.stringify({
    id,
    type: overrides.type ?? 'message.received',
    apiVersion: 2,
    ...(overrides.test ? { test: true } : {}),
    data: {
      sender: { id: 'u1', name: 'ลูกค้าสมมุติ' },
      ...(overrides.standby === undefined ? {} : { metadata: { standby: overrides.standby } }),
      object: {
        id: 'm1',
        conversationId: 'c1',
        accountId: 'a1',
        platform: 'facebook',
        direction: overrides.direction ?? 'incoming',
        message: 'ค่าส่งเท่าไหร่คะ',
      },
    },
  })
  const timestamp = String(Math.floor((overrides.sentAt ?? NOW) / 1000))
  const headers = new Headers({
    'webhook-id': id,
    'webhook-timestamp': timestamp,
    'webhook-signature': sign(overrides.secret ?? SECRET, id, timestamp, signedBody),
  })
  return receiveWebhook(db, SECRET, headers, overrides.tamper?.(signedBody) ?? signedBody, NOW)
}

test('รับข้อความที่ลายเซ็นถูกต้องและเก็บไว้รอทำงาน', () => {
  const db = openDatabase(':memory:')
  const result = send(db)
  assert.deepEqual([result.httpStatus, result.outcome], [200, 'accepted'])
  const event = getEvent(db, 'evt_1')
  assert.equal(event?.status, 'queued')
  assert.equal(event?.senderName, 'ลูกค้าสมมุติ')
})

test('ไม่รับลายเซ็นที่ทำจาก secret อื่น', () => {
  const db = openDatabase(':memory:')
  const other = `whsec_${randomBytes(32).toString('base64')}`
  assert.equal(send(db, { secret: other }).httpStatus, 400)
  assert.equal(getEvent(db, 'evt_1'), null)
})

test('ไม่รับข้อความที่ถูกแก้หลังลงลายเซ็น', () => {
  const db = openDatabase(':memory:')
  assert.equal(send(db, { tamper: (body) => body.replace('c1', 'c2') }).httpStatus, 400)
})

test('ไม่รับ timestamp ที่เก่าหรือล้ำหน้าเกิน 5 นาที', () => {
  const db = openDatabase(':memory:')
  assert.equal(send(db, { sentAt: NOW - 301_000 }).httpStatus, 400)
  assert.equal(send(db, { sentAt: NOW + 301_000 }).httpStatus, 400)
  assert.equal(send(db, { sentAt: NOW - 299_000 }).httpStatus, 200)
})

test('event ซ้ำตอบ 200 แต่ไม่ทำงานซ้ำ', () => {
  const db = openDatabase(':memory:')
  assert.equal(send(db).outcome, 'accepted')
  const repeated = send(db)
  assert.deepEqual([repeated.httpStatus, repeated.outcome], [200, 'duplicate'])
})

test('ข้ามแชทที่แอปอื่นดูแล ข้อความขาออก ข้อความทดสอบ และ event ชนิดอื่น', () => {
  const db = openDatabase(':memory:')
  for (const overrides of [{ standby: true }, { direction: 'outgoing' }, { test: true }, { type: 'webhook.test' }]) {
    const result = send(db, overrides)
    assert.deepEqual([result.httpStatus, result.outcome], [200, 'ignored'])
  }
  assert.equal(getEvent(db, 'evt_1'), null)
  assert.equal(send(db, { standby: false }).outcome, 'accepted')
})

test('ยังไม่ตั้ง secret ให้ตอบ 503 เพื่อให้ Zernio ส่งมาใหม่', () => {
  const db = openDatabase(':memory:')
  assert.equal(receiveWebhook(db, '', new Headers(), '{}', NOW).httpStatus, 503)
})

test('secret ที่ตั้งเองโดยไม่มี whsec_ ใช้เป็นข้อความตรง ๆ', () => {
  const db = openDatabase(':memory:')
  const body = JSON.stringify({ id: 'evt_9', type: 'webhook.test' })
  const timestamp = String(NOW / 1000)
  const headers = new Headers({
    'webhook-id': 'evt_9',
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,AAAA ${sign('my own secret', 'evt_9', timestamp, body)}`,
  })
  assert.equal(receiveWebhook(db, 'my own secret', headers, body, NOW).httpStatus, 200)
})
