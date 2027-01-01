import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createOrder, getEvent, getOrder, listForPerson, listOrders, openDatabase, recoverEvents, saveEvent, updateDraft,
} from '../lib/db.ts'
import { parseFaq } from '../lib/faq.ts'
import type { OutMessage } from '../lib/catalog.ts'
import { keepOnlyQuoted } from '../lib/order-ai.ts'
import type { OrderFields } from '../lib/order.ts'
import { processEvent, type Tools } from '../lib/process.ts'
import { EMPTY_SHOP, type ShopContent } from '../lib/shop.ts'

const FAQ = parseFaq(
  JSON.stringify([
    { topic: 'ค่าส่ง', keywords: ['ค่าส่ง'], answer: 'ค่าส่ง 40 บาทค่ะ' },
    { topic: 'ปลายทาง', keywords: ['ปลายทาง', 'COD'], answer: 'เก็บเงินปลายทางได้ค่ะ' },
  ]),
)
const CONTENT: ShopContent = {
  ...EMPTY_SHOP,
  answers: FAQ.map((entry, index) => ({ id: String(index), image: '', on: true, ...entry })),
}

function setup(overrides: Partial<Tools> = {}) {
  const db = openDatabase(':memory:')
  const sent: [conversationId: string, message: OutMessage, eventId: string][] = []
  const tools: Tools = {
    content: () => CONTENT,
    reply: async (...reply) => {
      sent.push(reply)
      return { status: 'sent' }
    },
    readWithClaude: async () => null,
    ...overrides,
  }
  let count = 0
  const receive = async (text: string, conversationId = 'c1') => {
    const eventId = `evt_${(count += 1)}`
    saveEvent(db, { eventId, conversationId, platform: 'facebook', senderName: 'ลูกค้าสมมุติ', text })
    return processEvent(db, eventId, tools)
  }
  return { db, sent, tools, receive }
}

test('คำถามที่ตรง FAQ ตอบหนึ่งครั้ง และใช้ event id กันส่งซ้ำ', async () => {
  const { db, sent, tools, receive } = setup()
  assert.equal(await receive('ค่ า ส่ ง เท่าไหร่คะะะะ'), 'replied')
  assert.deepEqual(sent, [['c1', 'ค่าส่ง 40 บาทค่ะ', 'evt_1']])
  assert.equal(await processEvent(db, 'evt_1', tools), null)
  assert.equal(sent.length, 1)
})

test('ถามสองเรื่องในข้อความเดียว ตอบครบทั้งสองเรื่อง', async () => {
  const { sent, receive } = setup()
  await receive('ค่าส่งกี่บาท มี cod ไหมครับ')
  assert.equal(sent[0]?.[1], 'ค่าส่ง 40 บาทค่ะ\n\nเก็บเงินปลายทางได้ค่ะ')
})

test('ไม่ตรง FAQ หรือไม่มีตัวอักษร ไม่ส่งอะไรและรอคนตอบ', async () => {
  const { db, sent, receive } = setup()
  assert.equal(await receive('กล่องของขวัญสีอะไรบ้างคะ'), 'person')
  assert.equal(await receive(''), 'person')
  assert.equal(sent.length, 0)
  assert.equal(listForPerson(db).length, 2)
})

test('ส่งคำตอบไม่สำเร็จ ให้ขึ้นรายการรอคนตอบ', async () => {
  const { db, receive } = setup({ reply: async () => ({ status: 'failed', reason: 'Zernio ตอบ 403' }) })
  assert.equal(await receive('ค่าส่งเท่าไหร่'), 'person')
  assert.match(listForPerson(db)[0]!.detail, /403/)
})

test('ออเดอร์ที่ทยอยส่งหลายข้อความรวมเป็นร่างเดียว ไม่ยืนยันเอง และไม่ตอบลูกค้า', async () => {
  const { db, sent, receive } = setup()
  assert.equal(await receive('เอาคุกกี้เนย 2 กล่องค่ะ'), 'order')
  assert.equal(await receive('มานี รักเรียน 0812345678\n9 ถ.สุขใจ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000'), 'order')
  assert.equal(await receive('เก็บปลายทางค่ะ'), 'order')
  const drafts = listOrders(db, 'draft')
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0]!.name, 'มานี รักเรียน')
  assert.equal(drafts[0]!.payment, 'cod')
  assert.equal(drafts[0]!.sourceText.split('\n').length, 4)
  assert.equal(listOrders(db, 'confirmed').length, 0)
  assert.equal(sent.length, 0)
})

test('ถามระหว่างที่มีร่างค้าง ยังได้คำตอบจาก FAQ', async () => {
  const { sent, receive } = setup()
  await receive('เอาคุกกี้เนย 2 กล่องค่ะ')
  assert.equal(await receive('มีเก็บปลายทางไหมคะ'), 'replied')
  assert.equal(sent.length, 1)
})

test('คนละแชทไม่ปนกัน', async () => {
  const { db, receive } = setup()
  await receive('เอาคุกกี้เนย 2 กล่องค่ะ', 'c1')
  await receive('เอากราโนล่า 1 ถุงค่ะ', 'c2')
  assert.equal(listOrders(db, 'draft').length, 2)
})

test('บันทึกจากหน้าที่เปิดค้างไว้ไม่ทับข้อมูลใหม่ และออเดอร์ที่ยืนยันแล้วแก้ตรง ๆ ไม่ได้', () => {
  const db = openDatabase(':memory:')
  const fields: OrderFields = { name: '', phone: '', address: '', items: [], payment: '' }
  const message = { eventId: 'e', conversationId: 'c', platform: 'facebook', senderName: '', text: 'x' }
  const id = createOrder(db, message, fields, 'rules')
  assert.equal(updateDraft(db, id, 1, { ...fields, name: 'ใหม่' }), true)
  assert.equal(updateDraft(db, id, 1, { ...fields, name: 'เก่า' }), false)
  assert.equal(updateDraft(db, id, 2, { ...fields, name: 'ใหม่', status: 'confirmed' }), true)
  assert.equal(updateDraft(db, id, 3, fields), false)
  assert.equal(getOrder(db, id)?.name, 'ใหม่')
})

test('Claude เติมได้เฉพาะช่องว่าง และทิ้งค่าที่ไม่มีในข้อความลูกค้า', async () => {
  const source = 'เอาคุกกี้เนย 2 กล่องค่ะ ส่งให้พี่นกที่ร้านตัดผมข้างตลาด 0812345678'
  const answer: OrderFields = {
    name: 'พี่นก',
    phone: '0899999999',
    address: 'ร้านตัดผมข้างตลาด',
    items: [{ name: 'บราวนี่', quantity: 9, unit: 'กล่อง' }],
    payment: '',
  }
  assert.deepEqual(keepOnlyQuoted(source, answer), {
    name: 'พี่นก', phone: '', address: 'ร้านตัดผมข้างตลาด', items: [], payment: '',
  })
  const { db, receive } = setup({ readWithClaude: async (text) => keepOnlyQuoted(text, answer) })
  await receive(source)
  const draft = listOrders(db, 'draft')[0]!
  assert.equal(draft.address, 'ร้านตัดผมข้างตลาด')
  assert.equal(draft.phone, '0812345678')
  assert.equal(draft.items[0]?.name, 'คุกกี้เนย')
  assert.equal(draft.readBy, 'claude')
})

test('เปิดแอปใหม่แล้วทำงานที่ค้างต่อ ส่วนที่นานเกินไปให้คนตอบ', () => {
  const db = openDatabase(':memory:')
  const message = { conversationId: 'c', platform: 'facebook', senderName: '', text: 'ค่าส่ง' }
  saveEvent(db, { ...message, eventId: 'old' }, 1_000)
  saveEvent(db, { ...message, eventId: 'new' }, 9_000)
  assert.deepEqual(recoverEvents(db, 5_000, 10_000), ['new'])
  assert.equal(getEvent(db, 'old')?.status, 'person')
})

test('faq.json ที่เขียนผิดบอกตำแหน่งที่ต้องแก้', () => {
  assert.throws(() => parseFaq('[{'), /faq\.json อ่านไม่ได้/)
  assert.throws(() => parseFaq('[{"topic":"ก","keywords":[],"answer":"ข"}]'), /รายการที่ 1 ไม่มี keywords/)
  assert.throws(() => parseFaq(`[{"topic":"ก","keywords":["กขค"],"answer":"${'ก'.repeat(1001)}"}]`), /ยาวเกิน/)
})
