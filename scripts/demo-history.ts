/**
 * แชทและออเดอร์ย้อนหลังของร้านคุกกี้ตัวอย่าง ใช้กับ npm run demo เท่านั้น
 * ทุกข้อความผ่านบอทตัวจริง คำตอบและร่างออเดอร์ที่เห็นจึงเป็นสิ่งที่บอททำได้จริง
 * ชื่อ เบอร์ และที่อยู่แต่งขึ้นทั้งหมด
 */
import type { DatabaseSync } from 'node:sqlite'
import { closeEvent, findOpenDraft, saveEvent, updateDraft, type IncomingMessage } from '../lib/db.ts'
import { missingFields } from '../lib/order.ts'
import { processEvent, type Tools } from '../lib/process.ts'
import { changeDraft, getDraft, getPublished, publish, type ShopContent } from '../lib/shop.ts'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** 'วันก่อน เวลา' ตามเวลาไทย หรือจำนวนนาทีก่อนเปิด demo */
type When = `${number} ${number}:${number}` | number
/** สิ่งที่คนในร้านทำต่อ พร้อมจำนวนนาทีหลังข้อความนั้น */
type Then = { confirm: number } | { cancel: number } | 'answered'
type Line = [when: When, chat: string, text: string, then?: Then]

const CUSTOMERS: Record<string, [name: string, platform: string]> = {
  kaew: ['แก้ว ใจงาม', 'facebook'], ton: ['Ton Kla', 'instagram'], ploy: ['Ploy P.', 'facebook'], boy: ['บอย บางนา', 'facebook'],
  fah: ['น้ำฟ้า ยิ้มง่าย', 'instagram'], aor: ['อร มีสุข', 'facebook'], jib: ['Jib Jib', 'instagram'], mint: ['มิ้นท์ ใจเย็น', 'facebook'],
  nat: ['Nat W.', 'facebook'], pim: ['พิม สดใส', 'facebook'], oat: ['โอ๊ต ขยันดี', 'instagram'], may: ['เมย์ รักสงบ', 'facebook'],
  golf: ['กอล์ฟ ตีไกล', 'facebook'], bow: ['Bow Bow', 'instagram'], nun: ['นุ่น อุ่นใจ', 'facebook'], tee: ['ตี๋ ใจใหญ่', 'facebook'],
  praew: ['แพรว พราวแสง', 'instagram'], win: ['วิน วันดี', 'facebook'], earn: ['เอิร์น ใจกว้าง', 'facebook'], ice: ['Ice S.', 'instagram'],
}

const LINES: Line[] = [
  ['5 09:12', 'kaew', 'มีอะไรขายบ้างคะ'],
  ['5 09:20', 'kaew', 'เอาช็อกชิป 2 กล่อง เรดเวลเวต 1 กล่องค่ะ'],
  ['5 09:24', 'kaew', 'แก้ว ใจงาม\n080-000-0101\n12/3 ซอยใจดี ถนนลาดพร้าว แขวงจอมพล เขตจตุจักร กรุงเทพ 10900\nโอนค่ะ', { confirm: 17 }],
  ['5 13:05', 'ton', 'ค่าส่งเท่าไหร่ครับ'],
  ['5 13:31', 'ton', 'รับมัทฉะ 2 กล่องครับ ชื่อ ต้น กล้าดี โทร 0800000102 ที่อยู่ 45 หมู่ 3 ต.ช้างเผือก อ.เมือง เชียงใหม่ 50300 เก็บปลายทางครับ', { confirm: 22 }],
  ['5 16:44', 'boy', 'ของอยู่ไหนแล้วครับ', 'answered'],

  ['4 10:02', 'ploy', 'สั่งโอ๊ตลูกเกด 1 กล่อง อัลมอนด์ 1 กล่อง เลมอน 1 กล่องค่ะ\nชื่อ พลอย พูนสุข\nโทร 0800000103\n88/1 ถนนมิตรภาพ ต.ในเมือง อ.เมือง ขอนแก่น 40000\nโอนเงินค่ะ', { confirm: 9 }],
  ['4 11:38', 'fah', 'เก็บได้กี่วันคะ'],
  ['4 11:45', 'fah', 'เอาคุกกี้กระปุก 1 กระปุกค่ะ ชื่อ น้ำฟ้า ยิ้มง่าย โทร 0800000104 ที่อยู่ 7/21 ถนนดีบุก ต.ตลาดใหญ่ อ.เมือง ภูเก็ต 83000 โอนค่ะ', { confirm: 31 }],
  ['4 15:10', 'aor', 'ขอใบเสร็จได้ไหมคะ'],
  ['4 19:26', 'jib', 'เอาสตรอว์เบอร์รี 1 กล่องค่ะ', { cancel: 45 }],

  ['3 09:40', 'aor', 'เอาคละรสคลาสสิก 5 กล่องค่ะ ชื่อ อร มีสุข โทร 0800000105 ที่อยู่ 199 ถนนบางแสนล่าง ต.แสนสุข อ.เมือง ชลบุรี 20130 โอนค่ะ', { confirm: 14 }],
  ['3 12:18', 'mint', 'ร้านอยุ่ไหนคะ'],
  ['3 12:25', 'mint', 'รับดับเบิลช็อก 2 กล่อง มัทฉะ 2 กล่องค่ะ ชื่อ มิ้นท์ ใจเย็น โทร 0800000106 ที่อยู่ 30/5 ถนนสุรนารายณ์ ต.ในเมือง อ.เมือง นครราชสีมา 30000 เก็บปลายทางค่ะ', { confirm: 12 }],
  ['3 17:52', 'nat', 'ได้ของแล้วครับ กล่องบุบมา 1 กล่อง ของแตกด้วย', 'answered'],

  ['2 08:55', 'pim', 'ตอนนี้มีโปรอะไรบ้างคะ'],
  ['2 09:03', 'pim', 'เอาช็อกชิป 1 กล่อง มัทฉะ 1 กล่อง เลมอน 1 กล่องค่ะ ชื่อ พิม สดใส โทร 0800000107 ที่อยู่ 64 ซอย 5 ถนนนิพัทธ์อุทิศ ต.หาดใหญ่ อ.หาดใหญ่ สงขลา 90110 โอนค่ะ', { confirm: 20 }],
  ['2 13:47', 'oat', 'รับเรดเวลเวต 3 กล่องครับ ชื่อ โอ๊ต ขยันดี โทร 0800000108 ที่อยู่ 11/9 ถนนรัตนาธิเบศร์ ต.บางกระสอ อ.เมือง นนทบุรี 11000 เก็บปลายทางครับ', { confirm: 8 }],
  ['2 20:15', 'may', 'สั่งเยอะลดไหมคะ จะใช้งานบริษัท 40 กล่อง'],

  ['1 09:08', 'golf', 'เอาคุกกี้กระปุก 2 กระปุกครับ ชื่อ กอล์ฟ ตีไกล โทร 0800000109 ที่อยู่ 5/2 ถนนสุขุมวิท ต.เชิงเนิน อ.เมือง ระยอง 21000 โอนครับ', { confirm: 11 }],
  ['1 11:30', 'bow', 'ช๊อกชิปเท่าไหร่คะ'],
  ['1 11:34', 'bow', 'เอาช็อกชิป 1 กล่อง สตรอว์เบอร์รี 1 กล่องค่ะ\nโบว์ เบิกบาน 0800000110\n72 ถนนบรมไตรโลกนารถ ต.ในเมือง อ.เมือง พิษณุโลก 65000\nเก็บปลายทางค่ะ', { confirm: 26 }],
  ['1 14:22', 'nun', 'เอาอัลมอนด์ 2 กล่อง โอ๊ตลูกเกด 1 กล่องค่ะ ชื่อ นุ่น อุ่นใจ โทร 0800000111 ที่อยู่ 18 ถนนโพศรี ต.หมากแข้ง อ.เมือง อุดรธานี 41000 โอนค่ะ', { confirm: 7 }],
  ['1 18:40', 'may', 'ขอคุยเรื่องใบเสนอราคาหน่อยค่ะ', 'answered'],

  [205, 'tee', 'สั่งดับเบิลช็อก 4 กล่องครับ ชื่อ ตี๋ ใจใหญ่ โทร 0800000112 ที่อยู่ 101/7 ซอยสุขใจ ถนนสุขุมวิท แขวงคลองตัน เขตคลองเตย กรุงเทพ 10110 โอนครับ', { confirm: 15 }],
  [168, 'praew', 'ใส่การ์ดอวยพรให้ได้ไหมคะ'],
  [131, 'win', 'ได้ของผิดรสครับ สั่งเลมอนแต่ได้มัทฉะ'],
  [96, 'earn', 'สั่งช็อกชิป 2 กล่อง เลมอน 2 กล่องค่ะ ชื่อ เอิร์น ใจกว้าง โทร 0800000113 ที่อยู่ 9 ถนนสีลม แขวงสีลม เขตบางรัก กรุงเทพ 10500 เก็บปลายทางค่ะ'],
  [74, 'ice', 'หวานมากไหมคะ'],
  [70, 'ice', 'เอามัทฉะ 1 กล่อง คุกกี้กระปุก 1 กระปุกค่ะ\nไอซ์ เย็นฉ่ำ\n33/4 ถนนพหลโยธิน ต.คลองหนึ่ง อ.คลองหลวง ปทุมธานี 12120'],
  [43, 'praew', 'แพ้นมกินรสไหนได้บ้างคะ'],
  [18, 'nat', 'เปิดกี่โมงครับ'],
]

const tools: Tools = {
  content: (db) => getPublished(db)?.content ?? null,
  reply: async () => ({ status: 'printed' }),
  readWithClaude: async () => null,
}

function toTime(when: When, now: number): number {
  if (typeof when === 'number') return now - when * MINUTE
  const [days, clock] = when.split(' ') as [string, string]
  const date = new Date(now + 7 * 60 * MINUTE - Number(days) * DAY).toISOString().slice(0, 10)
  return Date.parse(`${date}T${clock}:00+07:00`)
}

/** ร้านค่อย ๆ เติมข้อมูลมาสามครั้ง หน้าตั้งค่าจึงมีฉบับให้ลองย้อน */
function publishHistory(db: DatabaseSync, now: number): void {
  const latest = getDraft(db)
  const earlier: [days: number, content: ShopContent][] = [
    [21, { ...latest, products: latest.products.slice(0, 4), answers: latest.answers.slice(0, 4), shortcuts: latest.shortcuts.slice(0, 1) }],
    [13, { ...latest, products: latest.products.slice(0, 8), answers: latest.answers.slice(0, 6), shortcuts: latest.shortcuts.slice(0, 2) }],
    [6, latest],
  ]
  for (const [days, content] of earlier) {
    changeDraft(db, () => content)
    publish(db, now - days * DAY)
  }
}

export async function addHistory(db: DatabaseSync, now = Date.now()): Promise<void> {
  publishHistory(db, now)
  for (const [index, [when, chat, text, then]] of LINES.entries()) {
    const [senderName, platform] = CUSTOMERS[chat]!
    const message: IncomingMessage = { eventId: `evt_history_${index + 1}`, conversationId: `demo-history-${chat}`, platform, senderName, text }
    const at = toTime(when, now)
    saveEvent(db, message, at)
    await processEvent(db, message.eventId, tools)
    // ร่างที่เพิ่งสร้างลงเวลาตอนนี้ ย้อนไปเป็นเวลาที่ลูกค้าส่ง
    db.prepare('UPDATE orders SET createdAt = ?, updatedAt = ? WHERE conversationId = ? AND createdAt >= ?').run(at, at, message.conversationId, now)
    if (then === 'answered') closeEvent(db, message.eventId)
    else if (then) {
      const order = findOpenDraft(db, message.conversationId, 0)
      if (!order) throw new Error(`ข้อความตัวอย่างนี้ไม่ได้เป็นออเดอร์: ${text}`)
      const confirm = 'confirm' in then
      const missing = missingFields(order)
      if (confirm && missing.length > 0) throw new Error(`ออเดอร์ตัวอย่างยังขาด ${missing.join(', ')}: ${text}`)
      updateDraft(db, order.id, order.version, { ...order, status: confirm ? 'confirmed' : 'cancelled' }, at + (confirm ? then.confirm : then.cancel) * MINUTE)
    }
  }
}
