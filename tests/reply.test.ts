import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { sendReply } from '../lib/reply.ts'

process.env.DATABASE_FILE = ':memory:'

type Call = { url: string; headers: Record<string, string>; body: unknown }

/** จำลองคำตอบจาก Zernio ไม่มีการส่งออกเน็ตจริง */
function fakeZernio(...responses: (Response | Error)[]): Call[] {
  const calls: Call[] = []
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) })
    const next = responses.shift()!
    if (next instanceof Error) throw next
    return next
  })
  return calls
}

const failure = (status: number, code: string, headers = {}) => Response.json({ error: { code } }, { status, headers })

afterEach(() => {
  mock.restoreAll()
  delete process.env.ZERNIO_API_KEY
})

test('ไม่มี key ให้พิมพ์แทนการส่ง', async () => {
  const calls = fakeZernio()
  mock.method(console, 'log', () => {})
  assert.deepEqual(await sendReply('c1', 'สวัสดี', 'evt_1'), { status: 'printed' })
  assert.equal(calls.length, 0)
})

test('ส่งไปที่แชทเดิมพร้อม event id เป็น Idempotency-Key', async () => {
  process.env.ZERNIO_API_KEY = 'test-value'
  const calls = fakeZernio(Response.json({ messageId: 'm1' }))
  assert.deepEqual(await sendReply('c1', 'สวัสดี', 'evt_1'), { status: 'sent' })
  assert.equal(calls[0]!.url, 'https://api.zernio.com/v2/messages')
  assert.equal(calls[0]!.headers['Idempotency-Key'], 'evt_1')
  assert.deepEqual(calls[0]!.body, { conversationId: 'c1', message: 'สวัสดี' })
})

test('เน็ตหลุดหรือโดนจำกัดความถี่ ส่งใหม่ด้วย key เดิม', async () => {
  process.env.ZERNIO_API_KEY = 'test-value'
  const calls = fakeZernio(new Error('offline'), failure(429, 'rate_limited', { 'retry-after': '1' }), Response.json({}))
  assert.deepEqual(await sendReply('c1', 'สวัสดี', 'evt_1'), { status: 'sent' })
  assert.deepEqual(new Set(calls.map((call) => call.headers['Idempotency-Key'])), new Set(['evt_1']))
  assert.equal(calls.length, 3)
})

test('แอปอื่นถือแชทอยู่หรือ Zernio ล้มเหลว ไม่ส่งซ้ำ', async () => {
  process.env.ZERNIO_API_KEY = 'test-value'
  for (const response of [failure(409, 'not_thread_owner'), failure(502, 'platform_api_error')]) {
    const calls = fakeZernio(response)
    assert.equal((await sendReply('c1', 'สวัสดี', 'evt_1')).status, 'failed')
    assert.equal(calls.length, 1)
    mock.restoreAll()
  }
})
