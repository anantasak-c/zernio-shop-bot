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

/** อ่านไฟล์ใหม่ทุกครั้ง แก้ faq.json แล้วมีผลทันทีโดยไม่ต้อง build ใหม่ */
export function loadFaq(): FaqEntry[] {
  return parseFaq(readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), 'faq.json'), 'utf8'))
}

/** คืนคำตอบของทุกหัวข้อที่ลูกค้าถาม หรือ null เมื่อไม่ตรงหัวข้อใดเลย */
export function answerFromFaq(text: string, entries: FaqEntry[]): string | null {
  const message = searchKey(text)
  const answers: string[] = []
  let length = 0
  for (const entry of entries) {
    if (!entry.keywords.some((keyword) => message.includes(searchKey(keyword)))) continue
    if (length + entry.answer.length + 2 > MAX_REPLY_LENGTH) break
    answers.push(entry.answer)
    length += entry.answer.length + 2
  }
  return answers.length > 0 ? answers.join('\n\n') : null
}
