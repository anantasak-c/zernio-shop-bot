import { setTimeout as sleep } from 'node:timers/promises'
import type { OutMessage } from './catalog.ts'

const DEFAULT_BASE = 'https://api.zernio.com/v2'
export const apiBase = () => process.env.ZERNIO_API_BASE || DEFAULT_BASE

const TIMEOUT_MS = 10_000
const ATTEMPTS = 3
const MAX_WAIT_SECONDS = 30

type Answer = { ok: boolean; status: number; code: string; body: Record<string, unknown>; retryAfter: number }

/** status 0 คือต่อไม่ถึง */
async function call(apiKey: string, method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<Answer> {
  let response: Response
  try {
    response = await fetch(`${apiBase()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    return { ok: false, status: 0, code: '', body: {}, retryAfter: 0 }
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
  const error = data?.error as { code?: string } | undefined
  return {
    ok: response.ok,
    status: response.status,
    code: error?.code ?? '',
    body: data ?? {},
    retryAfter: Number(response.headers.get('retry-after')) || 0,
  }
}

/** ข้อความที่เจ้าของร้านอ่านแล้วรู้ว่าต้องทำอะไรต่อ */
export class ZernioError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

function explain({ status, code }: Answer): ZernioError {
  const text =
    status === 0
      ? 'ต่อ Zernio ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
      : status === 401
        ? 'API key ไม่ถูกต้องหรือถูกยกเลิกแล้ว คัดลอกใหม่จาก Zernio ให้ครบทุกตัว'
        : status === 403
          ? 'API key นี้สิทธิ์ไม่พอ ต้องเป็นแบบ read-write และสร้างโดยเจ้าของหรือแอดมินของบัญชี Zernio'
          : status === 429
            ? 'เรียก Zernio ถี่เกินไป รอ 1 นาทีแล้วลองใหม่'
            : status >= 500
              ? 'Zernio ขัดข้องชั่วคราว รอสักครู่แล้วลองใหม่'
              : `Zernio ไม่รับคำขอนี้ (${[status, code].filter(Boolean).join(' ')})`
  return new ZernioError(text, status)
}

async function ask(...request: Parameters<typeof call>): Promise<Record<string, unknown>> {
  const answer = await call(...request)
  if (!answer.ok) throw explain(answer)
  return answer.body
}

// ---------- เพจ ----------

export type Page = { id: string; platform: string; name: string; picture: string; ready: boolean }

const CHAT_PLATFORMS = ['facebook', 'instagram']
const MAX_LIST_PAGES = 5

export async function listPages(apiKey: string): Promise<Page[]> {
  const pages: Page[] = []
  let cursor = ''
  for (let i = 0; i < MAX_LIST_PAGES; i += 1) {
    const body = await ask(apiKey, 'GET', `/accounts?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    for (const account of (body.data as Record<string, unknown>[] | undefined) ?? []) {
      const platform = String(account.platform ?? '')
      if (!CHAT_PLATFORMS.includes(platform)) continue
      pages.push({
        id: String(account.id),
        platform,
        name: String(account.displayName || account.username || account.id),
        picture: String(account.profilePicture ?? ''),
        ready: (account.status ?? 'connected') === 'connected' && account.needsReconnection !== true,
      })
    }
    const next = body.pagination as { nextCursor?: string; hasMore?: boolean } | undefined
    if (!next?.hasMore || !next.nextCursor) break
    cursor = next.nextCursor
  }
  return pages
}

// ---------- webhook ----------

export type Hook = { id: string; secret: string }

// message.sent คือข้อความที่ส่งออกจากเพจ ใช้รับคำสั่งลัดที่แอดมินพิมพ์ในแชท
const EVENTS = ['message.received', 'message.sent']

const inner = (body: Record<string, unknown>) => (body.data ?? body.webhook ?? body) as Record<string, unknown>

async function readSecret(apiKey: string, id: string): Promise<string> {
  return String(inner(await ask(apiKey, 'GET', `/webhooks/${encodeURIComponent(id)}/credentials`)).secret ?? '')
}

/** มี webhook เดิมจะแก้ตัวเดิม ไม่สร้างซ้ำ เพราะจะทำให้บอทได้ข้อความสองรอบ */
export async function saveWebhook(apiKey: string, url: string, accountId: string, current: Hook | null): Promise<Hook> {
  const settings = { url, events: EVENTS, accountIds: [accountId], isActive: true }
  if (current?.id) {
    const changed = await call(apiKey, 'PATCH', `/webhooks/${encodeURIComponent(current.id)}`, settings)
    if (changed.ok) return { id: current.id, secret: current.secret || (await readSecret(apiKey, current.id)) }
    if (changed.status !== 404) throw explain(changed)
  }
  const body = inner(await ask(apiKey, 'POST', '/webhooks', { name: 'shop-bot', ...settings }, crypto.randomUUID()))
  const id = String(body.id ?? '')
  const secret = String(body.secret ?? '') || (id ? await readSecret(apiKey, id) : '')
  if (!id || !secret) throw new ZernioError('Zernio สร้าง webhook แล้วแต่ไม่ได้ส่ง secret กลับมา ลองกดเชื่อมอีกครั้ง', 200)
  return { id, secret }
}

export async function testWebhook(apiKey: string, id: string): Promise<void> {
  await ask(apiKey, 'POST', `/webhooks/${encodeURIComponent(id)}/tests`, {})
}

export async function deleteWebhook(apiKey: string, id: string): Promise<void> {
  const answer = await call(apiKey, 'DELETE', `/webhooks/${encodeURIComponent(id)}`)
  if (!answer.ok && answer.status !== 404) throw explain(answer)
}

// ---------- ส่งข้อความ ----------

export type SendResult = { status: 'sent' } | { status: 'failed'; reason: string }

/** รูปต้องมีที่อยู่เต็มที่ Facebook เปิดได้ */
export function toRequest(conversationId: string, message: OutMessage, mediaBase: string): Record<string, unknown> {
  const mediaUrl = (name: string) => `${mediaBase}/media/${name}`
  if (typeof message === 'string') return { conversationId, message }
  if ('image' in message) return { conversationId, attachmentUrl: mediaUrl(message.image), attachmentType: 'image' }
  return {
    conversationId,
    template: {
      type: 'generic',
      // Instagram ไม่รับช่องนี้
      ...(message.platform === 'facebook' ? { imageAspectRatio: 'square' } : {}),
      elements: message.cards.map((card) => ({
        title: card.title,
        subtitle: card.subtitle,
        ...(card.image ? { imageUrl: mediaUrl(card.image) } : {}),
        buttons: [{ type: 'postback', title: card.button, payload: card.payload }],
      })),
    },
  }
}

/**
 * ส่งในแชทเดิม ส่งซ้ำด้วย key เดิมภายใน 24 ชั่วโมง ลูกค้าจะไม่ได้ข้อความซ้ำ
 */
export async function sendMessage(apiKey: string, request: Record<string, unknown>, key: string): Promise<SendResult> {
  let reason = ''
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const answer = await call(apiKey, 'POST', '/messages', request, key)
    if (answer.ok) return { status: 'sent' }
    if (answer.status === 0) {
      reason = 'ต่อ Zernio ไม่ได้'
      if (attempt < ATTEMPTS) await sleep(attempt * 1000)
      continue
    }
    reason = `Zernio ตอบ ${answer.status} ${answer.code}`.trim()

    // 5xx อาจส่งถึงลูกค้าไปแล้ว จึงไม่ส่งซ้ำ ให้คนเปิดแชทดูแทน
    const canRetry = answer.status === 429 || answer.code === 'idempotency_conflict'
    if (!canRetry || attempt === ATTEMPTS) break
    const wait = answer.retryAfter || attempt * 2
    if (wait > MAX_WAIT_SECONDS) break
    await sleep(wait * 1000)
  }
  return { status: 'failed', reason }
}
