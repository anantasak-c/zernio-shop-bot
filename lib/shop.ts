import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { getSetting, setSetting } from './db.ts'
import { loadFaq } from './faq.ts'
import { isSameText, matchKey } from './match.ts'

/** ทุกอย่างที่ร้านตั้งให้บอท เก็บเป็นชุดเดียว แก้ในฉบับร่าง บอทใช้เฉพาะฉบับที่กด "นำไปใช้กับบอท" */
export type Size = { label: string; price: number }
export type Product = {
  id: string
  name: string
  group: string
  note: string
  image: string
  sizes: Size[]
  onSale: boolean
}
export type Answer = { id: string; topic: string; keywords: string[]; answer: string; image: string; on: boolean }
export type Shortcut = { id: string; words: string[]; text: string; image: string }
export type ShopContent = {
  shopName: string
  logo: string
  catalogWords: string[]
  catalogClosing: string
  priceClosing: string
  /** เรื่องที่บอทต้องเงียบและส่งให้คน แม้จะมีคำตรงกับคำตอบอื่น */
  personWords: string[]
  products: Product[]
  answers: Answer[]
  shortcuts: Shortcut[]
}

/** Instagram ไม่รับข้อความที่ยาวเกิน 1,000 ตัวอักษร */
export const MAX_REPLY_LENGTH = 1000
export const MAX_PRODUCTS = 200

/** ข้อความที่แสดงให้เจ้าของร้านอ่านได้ตรง ๆ */
export class ContentError extends Error {}

export const newId = () => randomBytes(5).toString('hex')

export const EMPTY_SHOP: ShopContent = {
  shopName: 'ร้านของฉัน',
  logo: '',
  catalogWords: ['รายการสินค้า', 'ดูสินค้า', 'สินค้าทั้งหมด', 'มีอะไรขาย', 'มีอะไรบ้าง', 'ขอเมนู', 'แคตตาล็อก'],
  catalogClosing: 'สนใจชิ้นไหนกดปุ่มใต้รูปได้เลยค่ะ',
  priceClosing: 'สนใจสั่ง พิมพ์จำนวน ชื่อ ที่อยู่ และเบอร์โทรไว้ได้เลยค่ะ',
  personWords: [
    'ยังไม่ถึง', 'ยังไม่ได้ของ', 'ยังไม่ได้รับ', 'ไม่ได้รับของ', 'ของเสีย', 'เสียหาย', 'ของแตก', 'ได้ของผิด', 'ส่งผิด',
    'คืนเงิน', 'คืนสินค้า', 'เปลี่ยนสินค้า', 'เคลม', 'ยกเลิก', 'เลขพัสดุ', 'พัสดุอยู่ไหน', 'ของถึงไหน', 'ของอยู่ไหน',
  ],
  products: [],
  answers: [],
  shortcuts: [],
}

const MEDIA_NAME = /^[a-f0-9]{24}\.jpg$/
export const isMediaName = (name: string) => MEDIA_NAME.test(name)

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ContentError(message)
}

function checkWords(words: string[], where: string): void {
  need(words.length > 0, `${where} ต้องมีอย่างน้อยหนึ่งคำ`)
  const short = words.find((word) => matchKey(word).length < 2)
  need(short === undefined, `${where} มีคำที่สั้นเกินไป: "${short}"`)
}

function checkText(text: string, where: string): void {
  need(text.length <= MAX_REPLY_LENGTH, `${where} ยาวเกิน ${MAX_REPLY_LENGTH} ตัวอักษร`)
}

/** ตรวจก่อนบันทึกทุกครั้ง หน้าเว็บและไฟล์ตัวอย่างใช้กฎเดียวกัน */
export function checkContent(content: ShopContent): ShopContent {
  need(content.shopName.trim(), 'ใส่ชื่อร้านก่อน')
  checkWords(content.catalogWords, 'คำที่เรียกดูสินค้า')
  checkText(content.catalogClosing, 'ข้อความปิดท้ายรายการสินค้า')
  checkText(content.priceClosing, 'ข้อความปิดท้ายราคา')
  need(content.products.length <= MAX_PRODUCTS, `ใส่สินค้าได้ไม่เกิน ${MAX_PRODUCTS} รายการ`)

  for (const product of content.products) {
    need(product.name.trim(), 'ใส่ชื่อสินค้าก่อน')
    need(product.name.length <= 80, `ชื่อ "${product.name.slice(0, 20)}…" ยาวเกิน 80 ตัวอักษร`)
    need(product.sizes.length > 0, `"${product.name}" ยังไม่มีราคา`)
    for (const size of product.sizes) {
      need(Number.isFinite(size.price) && size.price > 0 && size.price < 1_000_000, `ราคาของ "${product.name}" ต้องมากกว่า 0`)
    }
    need(product.sizes.length === 1 || product.sizes.every((size) => size.label), `"${product.name}" มีหลายราคา ใส่ชื่อขนาดให้ครบ`)
    const twin = content.products.find((other) => other.id !== product.id && isSameText(other.name, product.name))
    need(!twin, `มีสินค้าชื่อ "${product.name}" อยู่แล้ว`)
    checkText(product.note, `รายละเอียดของ "${product.name}"`)
  }
  for (const answer of content.answers) {
    need(answer.topic.trim(), 'ใส่หัวข้อคำตอบก่อน')
    checkWords(answer.keywords, `คำที่ลูกค้าใช้ใน "${answer.topic}"`)
    need(answer.answer.trim(), `"${answer.topic}" ยังไม่มีคำตอบ`)
    checkText(answer.answer, `คำตอบของ "${answer.topic}"`)
  }
  const used = new Map(content.catalogWords.map((word) => [matchKey(word), 'รายการสินค้า']))
  for (const shortcut of content.shortcuts) {
    const name = shortcut.words[0] ?? 'คำสั่งลัด'
    checkWords(shortcut.words, 'คำสั่งลัด')
    need(shortcut.text.trim() || shortcut.image, `คำสั่งลัด "${name}" ยังไม่มีข้อความหรือรูป`)
    checkText(shortcut.text, `ข้อความของ "${name}"`)
    for (const word of shortcut.words) {
      const owner = used.get(matchKey(word))
      need(!owner, `คำว่า "${word}" ใช้กับ ${owner} อยู่แล้ว`)
      used.set(matchKey(word), `"${name}"`)
    }
  }
  // ถ้าบอทส่งข้อความที่ตรงกับคำสั่งลัดพอดี จะกลายเป็นสั่งตัวเองวนไม่จบ
  const replies = [
    ...content.answers.map((answer) => answer.answer),
    ...content.shortcuts.map((shortcut) => shortcut.text),
    content.catalogClosing,
  ]
  const loop = replies.find((reply) => used.has(matchKey(reply)))
  need(loop === undefined, `ข้อความ "${loop}" ซ้ำกับคำสั่งลัด เปลี่ยนข้อความหรือคำสั่ง`)
  for (const image of [content.logo, ...[...content.products, ...content.answers, ...content.shortcuts].map((item) => item.image)]) {
    need(!image || isMediaName(image), 'ชื่อไฟล์รูปไม่ถูกต้อง')
  }
  return content
}

// ---------- ฉบับร่างและฉบับที่บอทใช้ ----------

/** เปิดครั้งแรกนำคำตอบจาก faq.json มาเป็นฉบับร่าง */
function firstDraft(): ShopContent {
  const answers = loadFaq().map((entry) => ({ id: newId(), image: '', on: true, ...entry }))
  return { ...EMPTY_SHOP, answers }
}

export function getDraft(db: DatabaseSync): ShopContent {
  const saved = getSetting(db, 'draft')
  if (saved) return { ...EMPTY_SHOP, ...(JSON.parse(saved) as ShopContent) }
  const draft = firstDraft()
  setSetting(db, 'draft', JSON.stringify(draft))
  return draft
}

/** อ่านแล้วบันทึกในจังหวะเดียว สองคนแก้คนละรายการพร้อมกันจึงไม่ทับกัน */
export function changeDraft(db: DatabaseSync, change: (draft: ShopContent) => ShopContent): ShopContent {
  const next = checkContent(change(getDraft(db)))
  setSetting(db, 'draft', JSON.stringify(next))
  return next
}

export type Published = { version: number; content: ShopContent; publishedAt: number }

function toPublished(row: Record<string, unknown>): Published {
  return {
    version: row.version as number,
    publishedAt: row.publishedAt as number,
    content: { ...EMPTY_SHOP, ...(JSON.parse(row.content as string) as ShopContent) },
  }
}

/** ฉบับที่บอทใช้ตอบอยู่ คืน null เมื่อร้านยังไม่เคยกดนำไปใช้ */
export function getPublished(db: DatabaseSync): Published | null {
  const row = db.prepare('SELECT * FROM published ORDER BY version DESC LIMIT 1').get()
  return row ? toPublished(row) : null
}

export function listPublished(db: DatabaseSync, limit = 10): Published[] {
  return db.prepare('SELECT * FROM published ORDER BY version DESC LIMIT ?').all(limit).map(toPublished)
}

const KEEP_VERSIONS = 30

export function publish(db: DatabaseSync, now = Date.now()): number {
  const content = checkContent(getDraft(db))
  const result = db
    .prepare('INSERT INTO published (content, publishedAt) VALUES (?, ?)')
    .run(JSON.stringify(content), now)
  const version = Number(result.lastInsertRowid)
  db.prepare('DELETE FROM published WHERE version <= ?').run(version - KEEP_VERSIONS)
  return version
}

/** ดึงฉบับเก่ากลับมาเป็นร่าง ต้องกดนำไปใช้อีกครั้งจึงจะมีผล */
export function restoreVersion(db: DatabaseSync, version: number): boolean {
  const row = db.prepare('SELECT * FROM published WHERE version = ?').get(version)
  if (!row) return false
  setSetting(db, 'draft', JSON.stringify(toPublished(row).content))
  return true
}

export function hasUnpublishedChanges(db: DatabaseSync): boolean {
  const live = getPublished(db)
  return !live || JSON.stringify(live.content) !== JSON.stringify(getDraft(db))
}

/** ร้านที่อัปเดตจากรุ่นที่ใช้ faq.json ต้องได้คำตอบเดิมต่อโดยไม่ต้องกดอะไร */
export function keepAnsweringAfterUpgrade(db: DatabaseSync): void {
  if (getSetting(db, 'draft') || getPublished(db)) return
  const usedBefore = db.prepare('SELECT 1 FROM events LIMIT 1').get() !== undefined
  getDraft(db)
  if (usedBefore) publish(db)
}
