import type { DatabaseSync } from 'node:sqlite'
import { describe, type OutMessage } from './catalog.ts'
import {
  claimEvent, createOrder, findOpenDraft, finishEvent, getOrder, repliedSince, updateDraft,
  type EventRow, type EventStatus,
} from './db.ts'
import { decide, findShortcut } from './decide.ts'
import { extractOrderWithClaude } from './order-ai.ts'
import { continuesOrder, extractOrder, fillEmpty, missingFields, type OrderFields } from './order.ts'
import { sendReply, type SendReply } from './reply.ts'
import { getPublished, type ShopContent } from './shop.ts'

/** ข้อความที่ตามมาภายในเวลานี้นับเป็นออเดอร์เดียวกัน */
const DRAFT_WINDOW_MS = 24 * 60 * 60 * 1000
/** รายการสินค้ายาวหลายข้อความ แชทเดิมขอซ้ำได้ทุก 60 วินาที */
const CATALOG_WAIT_MS = 60 * 1000

export type Tools = {
  /** ฉบับที่ร้านกดนำไปใช้แล้ว null คือยังไม่เคยกด */
  content: (db: DatabaseSync) => ShopContent | null
  reply: SendReply
  readWithClaude: (source: string) => Promise<OrderFields | null>
}

const defaultTools: Tools = {
  content: (db) => getPublished(db)?.content ?? null,
  reply: sendReply,
  readWithClaude: extractOrderWithClaude,
}

type Outcome = [status: EventStatus, detail: string, route?: string]

/** ทำงานกับข้อความหนึ่งรายการ: ร่างออเดอร์ ตอบคำถามซ้ำ หรือส่งต่อให้คน */
export async function processEvent(
  db: DatabaseSync,
  eventId: string,
  tools: Tools = defaultTools,
): Promise<EventStatus | null> {
  const event = claimEvent(db, eventId)
  if (!event) return null
  try {
    const [status, detail, route] = await handle(db, event, tools)
    finishEvent(db, eventId, status, detail, route)
    return status
  } catch (error) {
    console.error(`ทำงานกับข้อความ ${eventId} ไม่สำเร็จ`, error)
    finishEvent(db, eventId, 'person', (error as Error).message)
    return 'person'
  }
}

async function handle(db: DatabaseSync, event: EventRow, tools: Tools): Promise<Outcome> {
  const content = tools.content(db)
  if (!content) return ['person', 'ยังไม่ได้กด "นำไปใช้กับบอท"']

  if (event.kind === 'staff') {
    const shortcut = findShortcut(content, event.text, event.platform)
    return shortcut?.action === 'reply' ? send(event, shortcut.messages, shortcut.route, tools) : ['closed', 'ไม่ใช่คำสั่งลัดแล้ว']
  }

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

  const decision = decide(content, event)
  if (decision.action === 'person') return ['person', decision.why]
  if (decision.action === 'order') {
    const id = createOrder(db, event, decision.fields, 'rules')
    await fillWithClaude(db, id, tools)
    return ['order', `ร่างออเดอร์ ${id}`]
  }
  if (decision.route === 'catalog' && repliedSince(db, event.conversationId, 'catalog', event.receivedAt - CATALOG_WAIT_MS)) {
    return ['closed', 'เพิ่งส่งรายการสินค้าไปไม่ถึง 1 นาที']
  }
  return send(event, decision.messages, decision.route, tools)
}

/** ข้อความหนึ่งส่งไม่ได้ ข้อความที่เหลือยังส่งต่อ แล้วขึ้นรายการให้คนดู */
async function send(event: EventRow, messages: OutMessage[], route: string, tools: Tools): Promise<Outcome> {
  const failures: string[] = []
  let printed = false
  for (const [index, message] of messages.entries()) {
    const key = index === 0 ? event.eventId : `${event.eventId}-${index + 1}`
    const result = await tools.reply(event.conversationId, message, key)
    if (result.status === 'failed') failures.push(result.reason)
    if (result.status === 'printed') printed = true
  }
  if (failures.length > 0) {
    const count = messages.length === 1 ? '' : ` ${failures.length} จาก ${messages.length} ข้อความ`
    return ['person', `ส่งคำตอบไม่สำเร็จ${count}: ${failures[0]}`, route]
  }
  return [printed ? 'printed' : 'replied', messages.map(describe).join('\n\n'), route]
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
