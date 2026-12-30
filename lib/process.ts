import type { DatabaseSync } from 'node:sqlite'
import {
  claimEvent, createOrder, findOpenDraft, finishEvent, getOrder, updateDraft,
  type EventRow, type EventStatus,
} from './db.ts'
import { answerFromFaq, loadFaq, type FaqEntry } from './faq.ts'
import { extractOrderWithClaude } from './order-ai.ts'
import { continuesOrder, extractOrder, fillEmpty, missingFields, startsOrder, type OrderFields } from './order.ts'
import { sendReply, type SendReply } from './reply.ts'

/** ข้อความที่ตามมาภายในเวลานี้นับเป็นออเดอร์เดียวกัน */
const DRAFT_WINDOW_MS = 24 * 60 * 60 * 1000

export type Tools = {
  faq: () => FaqEntry[]
  reply: SendReply
  readWithClaude: (source: string) => Promise<OrderFields | null>
}

const defaultTools: Tools = { faq: loadFaq, reply: sendReply, readWithClaude: extractOrderWithClaude }

/** ทำงานกับข้อความหนึ่งรายการ: ร่างออเดอร์ ตอบคำถามซ้ำ หรือส่งต่อให้คน */
export async function processEvent(
  db: DatabaseSync,
  eventId: string,
  tools: Tools = defaultTools,
): Promise<EventStatus | null> {
  const event = claimEvent(db, eventId)
  if (!event) return null
  try {
    const [status, detail] = await handle(db, event, tools)
    finishEvent(db, eventId, status, detail)
    return status
  } catch (error) {
    console.error(`ทำงานกับข้อความ ${eventId} ไม่สำเร็จ`, error)
    finishEvent(db, eventId, 'person', (error as Error).message)
    return 'person'
  }
}

async function handle(db: DatabaseSync, event: EventRow, tools: Tools): Promise<[EventStatus, string]> {
  if (!event.text.trim()) return ['person', 'เป็นรูป สติกเกอร์ หรือข้อความที่ยาวเกินไป']

  const fields = extractOrder(event.text)
  const draft = findOpenDraft(db, event.conversationId, event.receivedAt - DRAFT_WINDOW_MS)
  if (draft && continuesOrder(event.text, fields)) {
    // คนอาจกดบันทึกพร้อมกัน อ่านร่างล่าสุดใหม่แล้วลองอีกครั้ง
    for (let current = getOrder(db, draft.id); current?.status === 'draft'; current = getOrder(db, draft.id)) {
      const saved = updateDraft(db, current.id, current.version, {
        ...fillEmpty(current, fields),
        sourceText: `${current.sourceText}\n${event.text}`,
      })
      if (!saved) continue
      await fillWithClaude(db, current.id, tools)
      return ['order', `เพิ่มข้อมูลในออเดอร์ ${current.id}`]
    }
  }
  if (startsOrder(event.text, fields)) {
    const id = createOrder(db, event, fields, 'rules')
    await fillWithClaude(db, id, tools)
    return ['order', `ร่างออเดอร์ ${id}`]
  }

  const answer = answerFromFaq(event.text, tools.faq())
  if (!answer) return ['person', 'ไม่ตรงกับคำถามใน faq.json']
  const result = await tools.reply(event.conversationId, answer, event.eventId)
  if (result.status === 'failed') return ['person', `ส่งคำตอบไม่สำเร็จ: ${result.reason}`]
  return [result.status === 'sent' ? 'replied' : 'printed', answer]
}

/** ร่างถูกบันทึกจากกฎก่อนเสมอ Claude เติมเฉพาะช่องที่ยังว่าง */
async function fillWithClaude(db: DatabaseSync, orderId: number, tools: Tools): Promise<void> {
  const before = getOrder(db, orderId)
  if (!before || missingFields(before).length === 0) return
  const extra = await tools.readWithClaude(before.sourceText)
  if (!extra) return
  const filled = fillEmpty(before, extra)
  if (missingFields(filled).length === missingFields(before).length) return
  // ถ้าคนแก้ไประหว่างรอ version จะไม่ตรง และค่าที่คนแก้จะไม่ถูกทับ
  updateDraft(db, orderId, before.version, { ...filled, readBy: 'claude' })
}
