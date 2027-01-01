import { readFileSync } from 'node:fs'
import path from 'node:path'
import { searchKey } from './text.ts'

export type FaqEntry = { topic: string; keywords: string[]; answer: string }

/** Instagram ไม่รับข้อความที่ยาวเกิน 1,000 ตัวอักษร */
const MAX_REPLY_LENGTH = 1000

export function parseFaq(json: string): FaqEntry[] {
  let entries: unknown
  try {
    entries = JSON.parse(json)
  } catch (error) {
    throw new Error(`faq.json อ่านไม่ได้ ตรวจเครื่องหมายคำพูดและจุลภาค: ${(error as Error).message}`)
  }
  if (!Array.isArray(entries)) throw new Error('faq.json ต้องเป็นรายการที่ขึ้นต้นด้วย [')

  for (const [index, entry] of entries.entries()) {
    const label = `faq.json รายการที่ ${index + 1}`
    if (typeof entry?.topic !== 'string') throw new Error(`${label} ไม่มี topic`)
    if (typeof entry.answer !== 'string' || !entry.answer.trim()) throw new Error(`${label} ไม่มี answer`)
    if (entry.answer.length > MAX_REPLY_LENGTH) throw new Error(`${label} คำตอบยาวเกิน ${MAX_REPLY_LENGTH} ตัวอักษร`)
    if (!Array.isArray(entry.keywords) || entry.keywords.length === 0) throw new Error(`${label} ไม่มี keywords`)
    for (const keyword of entry.keywords) {
      if (typeof keyword !== 'string' || searchKey(keyword).length < 2) {
        throw new Error(`${label} มี keyword ที่ว่างหรือสั้นเกินไป`)
      }
    }
  }
  return entries as FaqEntry[]
}

/** ใช้ครั้งแรกที่เปิดแอปเท่านั้น หลังจากนั้นแก้คำตอบในหน้า "คำตอบบอท" */
export function loadFaq(): FaqEntry[] {
  return parseFaq(readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), 'faq.json'), 'utf8'))
}
