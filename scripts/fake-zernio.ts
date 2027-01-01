/**
 * Zernio จำลองสำหรับลองในเครื่องและชุดทดสอบ ไม่ต่ออินเทอร์เน็ตและไม่ส่งข้อความหาใคร
 * key ที่ใช้ได้: sk_demo (ใช้ได้ปกติ) sk_readonly (สิทธิ์ไม่พอ) sk_empty (ยังไม่มีเพจ)
 */
import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { sign } from '../lib/signature.ts'

export type FakeHook = { id: string; url: string; events: string[]; accountIds: string[]; secret: string; isActive: boolean }
export type FakeZernio = {
  base: string
  hooks: Map<string, FakeHook>
  /** ข้อความที่แอปขอให้ส่งหาลูกค้า */
  sent: { key: string; body: Record<string, unknown> }[]
  /** ตอบข้อผิดพลาดกับการส่งครั้งถัดไป */
  failNext: (status: number, code: string) => void
  deliver: (hook: FakeHook, type: string, data: Record<string, unknown>, extra?: Record<string, unknown>) => Promise<number>
  close: () => Promise<void>
}

const ACCOUNTS = [
  { id: 'acc_cookie', platform: 'facebook', username: 'cookie.test', displayName: 'ร้านคุกกี้ (เพจทดสอบ)', status: 'connected', needsReconnection: false },
  { id: 'acc_lost', platform: 'facebook', username: 'old.page', displayName: 'เพจเก่าที่หลุดการเชื่อมต่อ', status: 'disconnected', needsReconnection: true },
  { id: 'acc_ig', platform: 'instagram', username: 'cookie.ig', displayName: 'cookie.ig', status: 'connected', needsReconnection: false },
  { id: 'acc_ads', platform: 'metaads', username: 'ads', displayName: 'บัญชีโฆษณา', status: 'connected', needsReconnection: false },
]

async function deliver(hook: FakeHook, type: string, data: Record<string, unknown>, extra = {}): Promise<number> {
  const id = `evt_${randomBytes(6).toString('hex')}`
  const body = JSON.stringify({ id, type, apiVersion: 2, createdAt: new Date().toISOString(), ...extra, data })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const response = await fetch(hook.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': timestamp,
      'webhook-signature': sign(hook.secret, id, timestamp, body),
    },
    body,
  })
  return response.status
}

export async function startFakeZernio(port = 0): Promise<FakeZernio> {
  const hooks = new Map<string, FakeHook>()
  const sent: FakeZernio['sent'] = []
  let failure: { status: number; code: string } | null = null

  const server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const body = chunks.length > 0 ? (JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>) : {}
    const reply = (status: number, data: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' }).end(status === 204 ? undefined : JSON.stringify(data))
    }
    const fail = (status: number, code: string) => reply(status, { error: { code, message: code } })

    const key = (request.headers.authorization ?? '').replace('Bearer ', '')
    if (!['sk_demo', 'sk_readonly', 'sk_empty'].includes(key)) return fail(401, 'invalid_api_key')
    const url = new URL(request.url ?? '/', 'http://fake')
    const [, resource, id, action] = url.pathname.replace(/^\/v2/, '').split('/')
    const method = request.method ?? 'GET'
    if (method !== 'GET' && key === 'sk_readonly') return fail(403, 'insufficient_permissions')

    if (resource === 'accounts') return reply(200, { data: key === 'sk_empty' ? [] : ACCOUNTS, pagination: { hasMore: false } })
    if (resource === 'messages' && method === 'POST') {
      if (failure) {
        const { status, code } = failure
        failure = null
        return fail(status, code)
      }
      sent.push({ key: String(request.headers['idempotency-key'] ?? ''), body })
      return reply(200, { conversationId: body.conversationId, messageId: `msg_${sent.length}` })
    }
    if (resource === 'webhooks') {
      if (!id && method === 'POST') {
        const hook: FakeHook = {
          id: `wh_${randomBytes(4).toString('hex')}`,
          url: String(body.url),
          events: body.events as string[],
          accountIds: body.accountIds as string[],
          secret: `whsec_${randomBytes(32).toString('base64')}`,
          isActive: true,
        }
        hooks.set(hook.id, hook)
        return reply(201, hook)
      }
      const hook = hooks.get(id ?? '')
      if (!hook) return fail(404, 'not_found')
      if (action === 'credentials') return reply(200, { secret: hook.secret })
      if (action === 'tests') {
        reply(202, { queued: true })
        void deliver(hook, 'webhook.test', {}, { test: true }).catch(() => {})
        return
      }
      if (method === 'PATCH') return reply(200, { ...Object.assign(hook, body), secret: undefined })
      if (method === 'DELETE') {
        hooks.delete(hook.id)
        return reply(204, null)
      }
    }
    return fail(404, 'not_found')
  })

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const address = server.address() as { port: number }
  return {
    base: `http://127.0.0.1:${address.port}/v2`,
    hooks,
    sent,
    failNext: (status, code) => {
      failure = { status, code }
    },
    deliver,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
