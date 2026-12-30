import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { extractOrderWithClaude } from '../lib/order-ai.ts'

const SOURCE = 'เอาคุกกี้เนย 2 กล่อง ส่งพี่นก ร้านตัดผมข้างตลาด'

/** จำลองคำตอบจาก Claude ไม่มีการเรียก API จริง */
function fakeClaude(status: number, body: object): Record<string, unknown>[] {
  const requests: Record<string, unknown>[] = []
  mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(init.body as string))
    return Response.json(body, { status, headers: { 'x-should-retry': 'false' } })
  })
  mock.method(console, 'warn', () => {})
  return requests
}

const message = (stopReason: string, text: string) => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'any', stop_reason: stopReason, stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
  content: text ? [{ type: 'text', text }] : [],
})

afterEach(() => {
  mock.restoreAll()
  delete process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_MODEL
})

test('ไม่ใส่ key ไม่มีการเรียก Claude', async () => {
  const requests = fakeClaude(200, {})
  assert.equal(await extractOrderWithClaude(SOURCE), null)
  assert.equal(requests.length, 0)
})

test('ใส่ key แล้วใช้โมเดลจาก .env และทิ้งค่าที่ลูกค้าไม่ได้พิมพ์', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-value'
  process.env.ANTHROPIC_MODEL = 'claude-haiku-5-5'
  const answer = {
    name: 'พี่นก', phone: '0899999999', address: 'ร้านตัดผมข้างตลาด',
    items: [{ name: 'คุกกี้เนย', quantity: 2, unit: 'กล่อง' }], payment: '',
  }
  const requests = fakeClaude(200, message('end_turn', JSON.stringify(answer)))
  assert.deepEqual(await extractOrderWithClaude(SOURCE), { ...answer, phone: '' })
  assert.equal(requests[0]!.model, 'claude-haiku-5-5')
  assert.ok(JSON.stringify(requests[0]!.messages).includes('พี่นก'))
})

test('Claude ปฏิเสธ ตอบไม่จบ หรือ key ผิด ให้ใช้ผลจากกฎต่อ', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-value'
  for (const [status, body] of [
    [200, message('refusal', '')],
    [200, message('max_tokens', '{"name":"พี่')],
    [401, { type: 'error', error: { type: 'authentication_error', message: 'invalid' } }],
  ] as const) {
    fakeClaude(status, body)
    assert.equal(await extractOrderWithClaude(SOURCE), null)
    mock.restoreAll()
  }
})
