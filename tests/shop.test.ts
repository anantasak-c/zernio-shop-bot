import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { buttonTitle, catalogMessages } from '../lib/catalog.ts'
import { openDatabase, saveEvent } from '../lib/db.ts'
import { decide } from '../lib/decide.ts'
import { readMedia, saveMedia } from '../lib/media.ts'
import { processEvent, type Tools } from '../lib/process.ts'
import { readSample } from '../lib/sample.ts'
import {
  changeDraft, checkContent, getDraft, getPublished, hasUnpublishedChanges, keepAnsweringAfterUpgrade, listPublished,
  publish, restoreVersion, type Product, type ShopContent,
} from '../lib/shop.ts'

const shop = readSample()
const product = (index: number, change: Partial<Product> = {}): Product => ({
  id: `p${index}`, name: `สินค้า ${index}`, group: 'รวม', note: '', image: '', sizes: [{ label: '', price: 100 }], onSale: true, ...change,
})
const withProducts = (products: Product[]): ShopContent => ({ ...shop, products })

test('แก้ร่างแล้วบอทยังใช้ฉบับเดิม จนกว่าจะกดนำไปใช้', () => {
  const db = openDatabase(':memory:')
  assert.equal(getPublished(db), null)
  changeDraft(db, () => shop)
  publish(db, 1)
  assert.equal(hasUnpublishedChanges(db), false)
  changeDraft(db, (draft) => ({ ...draft, shopName: 'ชื่อใหม่' }))
  assert.equal(hasUnpublishedChanges(db), true)
  assert.equal(getPublished(db)!.content.shopName, shop.shopName)
  publish(db, 2)
  assert.equal(getPublished(db)!.content.shopName, 'ชื่อใหม่')

  const first = listPublished(db).at(-1)!
  assert.equal(restoreVersion(db, first.version), true)
  assert.equal(getDraft(db).shopName, shop.shopName)
  assert.equal(getPublished(db)!.content.shopName, 'ชื่อใหม่')
  assert.equal(restoreVersion(db, 999), false)
})

test('ข้อมูลที่ผิดไม่ถูกบันทึก และบอกว่าต้องแก้ตรงไหน', () => {
  const db = openDatabase(':memory:')
  changeDraft(db, () => shop)
  const bad: [RegExp, (draft: ShopContent) => ShopContent][] = [
    [/ต้องมากกว่า 0/, () => withProducts([product(1, { sizes: [{ label: '', price: 0 }] })])],
    [/ต้องมากกว่า 0/, () => withProducts([product(1, { sizes: [{ label: '', price: Number.NaN }] })])],
    [/ใส่ชื่อขนาดให้ครบ/, () => withProducts([product(1, { sizes: [{ label: 'เล็ก', price: 1 }, { label: '', price: 2 }] })])],
    [/อยู่แล้ว/, () => withProducts([product(1), product(2, { name: 'สินค้า  1' })])],
    [/ชื่อไฟล์รูปไม่ถูกต้อง/, () => withProducts([product(1, { image: '../shop.db' })])],
    [/อย่างน้อยหนึ่งคำ/, (draft) => ({ ...draft, answers: [{ ...draft.answers[0]!, keywords: [] }] })],
    [/อยู่แล้ว/, (draft) => ({ ...draft, shortcuts: [{ id: 'x', words: ['รายการสินค้า'], text: 'ก ข ค', image: '' }] })],
    [/ซ้ำกับคำสั่งลัด/, (draft) => ({ ...draft, answers: [{ ...draft.answers[0]!, answer: 'kbank' }] })],
  ]
  for (const [message, change] of bad) assert.throws(() => changeDraft(db, change), message)
  assert.deepEqual(getDraft(db), shop)
})

test('แบ่งการ์ดแถวละไม่เกิน 10 ใบ แยกตามหมวด และไม่มีสินค้าที่ปิดขาย', () => {
  const products = [
    ...Array.from({ length: 23 }, (_, i) => product(i)),
    product(90, { group: 'อีกหมวด' }),
    product(91, { onSale: false, name: 'ของหมด' }),
  ]
  const messages = catalogMessages(withProducts(products), 'facebook')
  const rows = messages.flatMap((message) => (typeof message === 'object' && 'cards' in message ? [message.cards] : []))
  assert.deepEqual(rows.map((row) => row.length), [10, 10, 3, 1])
  assert.deepEqual(messages.filter((message) => typeof message === 'string'), ['รวม', 'อีกหมวด', shop.catalogClosing])
  assert.ok(!JSON.stringify(messages).includes('ของหมด'))
})

test('ข้อความบนการ์ดไม่เกินที่ Messenger รับ', () => {
  const long = product(1, { name: 'คุกกี้'.repeat(13), sizes: Array.from({ length: 9 }, (_, i) => ({ label: `ขนาดที่ ${i}`, price: 1000 + i })) })
  const row = catalogMessages(withProducts([long]), 'facebook').find((message) => typeof message === 'object')
  assert.ok(row && 'cards' in row)
  const card = row.cards[0]!
  assert.ok([...card.title].length <= 80 && [...card.subtitle].length <= 80 && [...card.button].length <= 20)
})

test('ช่องทางที่ไม่มีการ์ดได้เป็นข้อความพร้อมราคา', () => {
  const messages = catalogMessages(shop, 'line')
  assert.ok(messages.every((message) => typeof message === 'string'))
  assert.match(messages.join('\n'), /• ช็อกชิป กล่อง 4 ชิ้น 120 บาท/)
})

test('กดปุ่มบนการ์ดได้ราคาของชิ้นนั้น แม้ Zernio ส่งมาแค่ข้อความบนปุ่ม', () => {
  for (const item of shop.products.filter((one) => one.onSale)) {
    for (const incoming of [{ text: '', payload: `product:${item.id}` }, { text: buttonTitle(item) }]) {
      const decision = decide(shop, incoming)
      assert.ok(decision.action === 'reply' && decision.route === 'product')
      assert.ok((decision.messages[0] as string).startsWith(`${item.name}\n`), item.name)
    }
  }
})

function bot(content: ShopContent | null, reply?: Tools['reply']) {
  const db = openDatabase(':memory:')
  const sent: [message: unknown, key: string][] = []
  const tools: Tools = {
    content: () => content,
    readWithClaude: async () => null,
    reply: reply ?? (async (_chat, message, key) => {
      sent.push([message, key])
      return { status: 'sent' }
    }),
  }
  let count = 0
  const receive = (text: string, now: number, extra = {}) => {
    const eventId = `evt_${(count += 1)}`
    saveEvent(db, { eventId, conversationId: 'c', platform: 'facebook', senderName: '', text, ...extra }, now)
    return processEvent(db, eventId, tools)
  }
  return { db, sent, receive }
}

test('ขอดูสินค้าซ้ำใน 1 นาทีไม่ส่งอีกรอบ แต่แอดมินสั่งได้เสมอ', async () => {
  const { sent, receive } = bot(shop)
  assert.equal(await receive('รายการสินค้า', 0), 'replied')
  const once = sent.length
  assert.equal(new Set(sent.map(([, key]) => key)).size, once)
  assert.equal(await receive('รายการสินค้า', 30_000), 'closed')
  assert.equal(sent.length, once)
  assert.equal(await receive('รายการสินค้า', 31_000, { kind: 'staff' }), 'replied')
  assert.equal(await receive('รายการสินค้า', 61_000), 'replied')
  assert.equal(sent.length, once * 3)
})

test('การ์ดแถวหนึ่งส่งไม่ได้ แถวที่เหลือยังไปต่อ และขึ้นรายการให้คนดู', async () => {
  let calls = 0
  const { receive } = bot(shop, async () => ((calls += 1) === 2 ? { status: 'failed', reason: 'Zernio ตอบ 400' } : { status: 'sent' }))
  assert.equal(await receive('รายการสินค้า', 0), 'person')
  assert.equal(calls, catalogMessages(shop, 'facebook').length)
})

test('ยังไม่เคยกดนำไปใช้ บอทไม่ตอบอะไร', async () => {
  const { sent, receive } = bot(null)
  assert.equal(await receive('ค่าส่งเท่าไหร่', 0), 'person')
  assert.equal(sent.length, 0)
})

test('ร้านที่อัปเดตจากรุ่นก่อนได้คำตอบเดิมต่อ ส่วนร้านใหม่ต้องกดนำไปใช้เอง', () => {
  const fresh = openDatabase(':memory:')
  keepAnsweringAfterUpgrade(fresh)
  assert.equal(getPublished(fresh), null)
  const old = openDatabase(':memory:')
  saveEvent(old, { eventId: 'e', conversationId: 'c', platform: 'facebook', senderName: '', text: 'เดิม' })
  keepAnsweringAfterUpgrade(old)
  assert.ok(getPublished(old)!.content.answers.length > 0)
})

test('ร้านตัวอย่างผ่านกฎเดียวกับร้านจริง', () => {
  assert.equal(checkContent(readSample()).products.length, 11)
})

test('รับเฉพาะรูป JPEG จริงที่ไม่ใหญ่เกิน และเปิดไฟล์นอกโฟลเดอร์รูปไม่ได้', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'shop-bot-'))
  process.env.DATABASE_FILE = path.join(folder, 'shop.db')
  try {
    writeFileSync(path.join(folder, 'shop.db'), 'ความลับ')
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)])
    const name = saveMedia(jpeg)
    assert.deepEqual(readMedia(name), jpeg)
    for (const bytes of [Buffer.from('<script>alert(1)</script>'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]), Buffer.alloc(0)]) {
      assert.throws(() => saveMedia(bytes), /ไม่ใช่รูป/)
    }
    assert.throws(() => saveMedia(Buffer.concat([jpeg, Buffer.alloc(1_500_000)])), /ใหญ่เกินไป/)
    for (const bad of ['../shop.db', '..%2Fshop.db', 'shop.db', '', `${name}/../../shop.db`]) assert.equal(readMedia(bad), null, bad)
  } finally {
    delete process.env.DATABASE_FILE
    rmSync(folder, { recursive: true })
  }
})
