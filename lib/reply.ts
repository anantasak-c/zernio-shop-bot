import { setTimeout as sleep } from 'node:timers/promises'

const ENDPOINT = 'https://api.zernio.com/v2/messages'
const ATTEMPTS = 3
const MAX_WAIT_SECONDS = 30

export type ReplyResult = { status: 'sent' } | { status: 'printed' } | { status: 'failed'; reason: string }
export type SendReply = (conversationId: string, message: string, eventId: string) => Promise<ReplyResult>

/**
 * ส่งคำตอบกลับในแชตเดิม
 * ใช้ event id เป็น Idempotency-Key ส่งซ้ำด้วย key เดิมภายใน 24 ชั่วโมง ลูกค้าจะไม่ได้ข้อความซ้ำ
 */
export const sendReply: SendReply = async (conversationId, message, eventId) => {
  const apiKey = process.env.ZERNIO_API_KEY
  if (!apiKey) {
    console.log(`\n[ยังไม่ส่งจริง] ตอบแชต ${conversationId}\n${message}\n`)
    return { status: 'printed' }
  }

  let reason = ''
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    let response: Response
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': eventId,
        },
        body: JSON.stringify({ conversationId, message }),
        signal: AbortSignal.timeout(10_000),
      })
    } catch {
      reason = 'ต่อ Zernio ไม่ได้'
      if (attempt < ATTEMPTS) await sleep(attempt * 1000)
      continue
    }
    if (response.ok) return { status: 'sent' }

    const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
    const code = body?.error?.code ?? ''
    reason = `Zernio ตอบ ${response.status} ${code}`.trim()

    // 5xx อาจส่งถึงลูกค้าไปแล้ว จึงไม่ส่งซ้ำ ให้คนเปิดแชตดูแทน
    const canRetry = response.status === 429 || code === 'idempotency_conflict'
    if (!canRetry || attempt === ATTEMPTS) break
    const wait = Number(response.headers.get('retry-after')) || attempt * 2
    if (wait > MAX_WAIT_SECONDS) break
    await sleep(wait * 1000)
  }
  return { status: 'failed', reason }
}
