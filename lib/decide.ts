import { catalogMessages, buttonTitle, onSale, productFromPayload, productMessages, type OutMessage } from './catalog.ts'
import { findKeyword, isSameText, type Match } from './match.ts'
import { extractOrder, startsOrder, type OrderFields } from './order.ts'
import { MAX_REPLY_LENGTH, type Answer, type Product, type Shortcut, type ShopContent } from './shop.ts'
import { isQuestion, normalize } from './text.ts'

/** why คือเหตุผลที่แสดงให้เจ้าของร้านอ่านในช่องลองพิมพ์ */
export type Decision =
  | { action: 'order'; fields: OrderFields; why: string }
  | { action: 'reply'; route: 'catalog' | 'product' | 'answer' | 'shortcut'; messages: OutMessage[]; why: string }
  /** unknown คือยังไม่มีคำตอบเรื่องนี้ ร้านเพิ่มเองได้ */
  | { action: 'person'; why: string; unknown?: true }

export type Incoming = { text: string; payload?: string; platform?: string }

// "โอนแล้วนะคะ" "รับของแล้วค่ะ"
const TELLS_IT_IS_DONE = /แล้ว(?:\s|นะ|ค่ะ|คะ|ค่า|ครับ|คับ|จ้า|จ้ะ)*$/
const ASKS_PRICE = /ราคา|เท่าไหร่|เท่าไร|เท่าไหน|กี่บาท|ขายยังไง/
const ASKS_TO_SEE = /ขอดู|ดูรูป|ขอรูป|^สนใจ/
const ASKS_IF_SOLD = /มี[^\n]{0,40}(?:ไหม|มั้ย|มั๊ย|ไม๊|หรือเปล่า|รึเปล่า|หรือยัง)/

function because(match: Match): string {
  return match.exact ? `เจอคำว่า "${match.keyword}"` : `"${match.typed}" ใกล้เคียงกับ "${match.keyword}"`
}

/**
 * ตัดสินว่าจะทำอะไรกับข้อความลูกค้า ใช้ฟังก์ชันเดียวกันทั้งแชทจริงและช่องลองพิมพ์
 * ไม่ส่งข้อความและไม่แตะฐานข้อมูล
 */
export function decide(content: ShopContent, { text, payload = '', platform = 'facebook' }: Incoming): Decision {
  const tapped = productFromPayload(content, payload) ?? onSale(content).find((product) => isSameText(text, buttonTitle(product)))
  if (tapped) {
    return { action: 'reply', route: 'product', messages: productMessages(content, tapped), why: `กดสนใจ "${tapped.name}"` }
  }
  if (!text.trim()) return { action: 'person', why: 'เป็นรูป สติกเกอร์ หรือข้อความที่ยาวเกินไป' }

  const fields = extractOrder(text)
  // ข้อความที่มีเบอร์หรือที่อยู่คือข้อมูลสั่งซื้อ ให้ไปที่ออเดอร์ก่อน
  const concern = fields.phone || fields.address ? null : findKeyword(text, content.personWords)
  const handOver: Decision | null = concern && { action: 'person', why: `${because(concern)} เรื่องนี้ให้คนตอบ` }
  if (handOver && concern?.exact) return handOver
  if (startsOrder(text, fields)) return { action: 'order', fields, why: 'อ่านแล้วเป็นการสั่งซื้อ' }
  if (TELLS_IT_IS_DONE.test(normalize(text)) && !isQuestion(text)) {
    return { action: 'person', why: 'ลูกค้าแจ้งให้ทราบ ไม่ได้ถาม' }
  }

  const answer = findAnswers(content, text)
  if (handOver && !answer?.exact) return handOver
  return answer?.decision ?? findProduct(content, text) ?? findCatalog(content, text, platform) ?? {
    action: 'person',
    why: 'ไม่ตรงกับคำตอบ สินค้า หรือคำที่ตั้งไว้',
    unknown: true,
  }
}

function findAnswers(content: ShopContent, text: string): { decision: Decision; exact: boolean } | null {
  const found = content.answers
    .filter((answer) => answer.on)
    .map((answer) => ({ answer, match: findKeyword(text, answer.keywords) }))
    .filter((hit): hit is { answer: Answer; match: Match } => hit.match !== null)
    .sort((a, b) => a.match.cost - b.match.cost)
  if (found.length === 0) return null

  // ตรงตัวหลายเรื่องตอบได้ทุกเรื่อง แต่ถ้ามีแค่คำใกล้เคียง เลือกเรื่องที่ใกล้ที่สุดเรื่องเดียว
  const exact = found.filter((hit) => hit.match.exact)
  const chosen = exact.length > 0 ? content.answers.flatMap((answer) => exact.filter((hit) => hit.answer === answer)) : [found[0]!]

  const parts: string[] = []
  const images: OutMessage[] = []
  let length = 0
  for (const { answer } of chosen) {
    if (length + answer.answer.length + 2 > MAX_REPLY_LENGTH && parts.length > 0) break
    parts.push(answer.answer)
    length += answer.answer.length + 2
    if (answer.image) images.push({ image: answer.image })
  }
  const why = chosen.map((hit) => `${because(hit.match)} ในเรื่อง${hit.answer.topic}`).join(' และ ')
  return { decision: { action: 'reply', route: 'answer', messages: [parts.join('\n\n'), ...images], why }, exact: exact.length > 0 }
}

function findProduct(content: ShopContent, text: string): Decision | null {
  const message = normalize(text).trim()
  if (![ASKS_PRICE, ASKS_TO_SEE, ASKS_IF_SOLD].some((asks) => asks.test(message))) return null
  const hits = onSale(content)
    .map((product) => ({ product, match: findKeyword(text, [product.name]) }))
    .filter((hit): hit is { product: Product; match: Match } => hit.match !== null)
    // ชื่อยาวกว่าเจาะจงกว่า เช่น "ช็อกชิปกล่องใหญ่" มาก่อน "ช็อกชิป"
    .sort((a, b) => a.match.cost - b.match.cost || b.product.name.length - a.product.name.length)
  const best = hits[0]
  if (!best) return null
  return {
    action: 'reply',
    route: 'product',
    messages: [...(best.product.image ? [{ image: best.product.image }] : []), ...productMessages(content, best.product)],
    why: `ถามถึง "${best.product.name}" (${because(best.match)})`,
  }
}

function findCatalog(content: ShopContent, text: string, platform: string): Decision | null {
  const match = findKeyword(text, content.catalogWords)
  if (!match) return null
  const messages = catalogMessages(content, platform)
  if (messages.length === 0) return { action: 'person', why: `${because(match)} แต่ยังไม่มีสินค้าที่เปิดขาย` }
  return { action: 'reply', route: 'catalog', messages, why: `${because(match)} จึงส่งรายการสินค้า` }
}

/** แอดมินต้องพิมพ์ตรงทั้งข้อความ จะได้ไม่ส่งของแทรกระหว่างที่คุยกับลูกค้า */
export function findShortcut(content: ShopContent, text: string, platform = 'facebook'): Decision | null {
  const word = content.catalogWords.find((candidate) => isSameText(candidate, text))
  if (word) {
    const messages = catalogMessages(content, platform)
    return messages.length > 0 ? { action: 'reply', route: 'shortcut', messages, why: `แอดมินพิมพ์ "${word}"` } : null
  }
  const shortcut = content.shortcuts.find((candidate) => candidate.words.some((item) => isSameText(item, text)))
  return shortcut
    ? { action: 'reply', route: 'shortcut', messages: shortcutMessages(shortcut), why: `แอดมินพิมพ์ "${shortcut.words[0]}"` }
    : null
}

export function shortcutMessages(shortcut: Shortcut): OutMessage[] {
  return [...(shortcut.text.trim() ? [shortcut.text] : []), ...(shortcut.image ? [{ image: shortcut.image }] : [])]
}
