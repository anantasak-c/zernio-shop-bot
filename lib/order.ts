import { isQuestion, normalize } from './text.ts'

export type Payment = 'transfer' | 'cod' | ''
export type OrderItem = { name: string; quantity: number; unit: string }
export type OrderFields = {
  name: string
  phone: string
  address: string
  items: OrderItem[]
  payment: Payment
}

const THAI = '\\u0E00-\\u0E7F'

// ---------- เบอร์โทร ----------

const PHONE = /(?<!\d)(?:\+?66[\s.-]*(?:\(0\))?|0)\d(?:[\s.-]?\d){7,8}(?!\d)/g
const PHONE_LABEL = /(?:เบอร์(?:โทร(?:ศัพท์)?|ติดต่อ)?|โทรศัพท์|โทร\.?|มือถือ|tel\.?|phone)\s*[:：.]?\s*$/i

export function normalizePhone(text: string): string {
  const digits = normalize(text).replace(/\D/g, '').replace(/^660?/, '0')
  return /^0[689]\d{8}$/.test(digits) || /^0[2-7]\d{7}$/.test(digits) ? digits : ''
}

function takePhone(text: string): [phone: string, rest: string] {
  for (const match of text.matchAll(PHONE)) {
    const phone = normalizePhone(match[0])
    if (!phone) continue
    const before = text.slice(0, match.index).replace(PHONE_LABEL, '')
    return [phone, `${before}\n${text.slice(match.index + match[0].length)}`]
  }
  return ['', text]
}

// ---------- วิธีจ่าย ----------

const NOT_PAYMENT = /ไม่(?:เอา|ใช่|สะดวก|อยาก)?\s*(?:เก็บ(?:เงิน)?\s*ปลายทาง|ปลายทาง|โอน(?:เงิน)?)/g
const COD = /(?:(?:จ่าย|ชำระ|เก็บ)(?:เงิน)?\s*)?ปลายทาง|(?<![a-z])cod(?![a-z])/gi
const TRANSFER = /(?:จ่าย|ชำระ)?(?:แบบ|โดย|ผ่าน)?โอน(?:เงิน|จ่าย|ชำระ)?(?:แล้ว|เลย)?|พร้อมเพย์|promptpay/gi

function takePayment(text: string): [payment: Payment, rest: string] {
  const positive = text.replace(NOT_PAYMENT, '\n')
  const cod = positive.search(COD) >= 0
  const transfer = positive.search(TRANSFER) >= 0
  const rest = positive.replace(COD, '\n').replace(TRANSFER, '\n')
  // พูดถึงทั้งสองแบบ ให้คนตรวจเป็นผู้เลือก
  if (cod === transfer) return ['', rest]
  return [cod ? 'cod' : 'transfer', rest]
}

// ---------- สินค้า ----------

const UNITS = [
  'กระปุก', 'กระป๋อง', 'กระสอบ', 'กล่อง', 'กิโลกรัม', 'กิโล', 'กก\\.?(?!\\.)', 'โล', 'ขีด', 'ก้อน', 'แก้ว', 'ขวด', 'คู่', 'เครื่อง',
  'ชิ้น', 'ชุด', 'ซอง', 'เซ็ต', 'เซต', 'ดอก', 'ตัว', 'ต้น', 'ถ้วย', 'ถาด', 'ถุง', 'แท่ง', 'ใบ', 'ผืน', 'แผ่น', 'แพ็ค', 'แพ็ก', 'แพค',
  'ม้วน', 'เม็ด', 'ลัง', 'ลูก', 'เล่ม', 'เส้น', 'หลอด', 'ห่อ', 'หัว', 'โหล', 'อัน',
]
const UNIT = `(?:${UNITS.join('|')})(?:ใหญ่|เล็ก|กลาง)?`
const NUMBER_WORDS: Record<string, number> = {
  หนึ่ง: 1, นึง: 1, สอง: 2, สาม: 3, สี่: 4, ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9, สิบ: 10,
}
const QUANTITY = `(?:\\d{1,4}(?:\\.\\d{1,2})?|${Object.keys(NUMBER_WORDS).join('|')})`

const ITEM = new RegExp(
  [
    // "คุกกี้ 2 กล่อง" ถ้าตามด้วยจำนวนอีกชุด เช่น "ข้าว 5 กก. 2 ถุง" ตัวแรกคือขนาด ไม่ใช่จำนวน
    `(?<![\\d./])(?<q1>${QUANTITY})\\s*(?<u1>${UNIT})(?!\\s*[x×*]?\\s*${QUANTITY}\\s*${UNIT})`,
    // "คุกกี้ x2" หรือ "คุกกี้ x 2 กล่อง"
    `(?<![a-z])[x×*]\\s*(?<q2>\\d{1,4})(?!\\d)\\s*(?<u2>${UNIT})?`,
    // "คุกกี้กล่องนึง"
    `(?<u3>${UNIT})\\s*(?<q3>หนึ่ง|นึง|เดียว)`,
    // "คุกกี้ 2" ท้ายบรรทัด
    `(?<=[^\\s\\d][^\\S\\n]+)(?<q4>\\d{1,2})(?=[^\\S\\n]*(?:$|\\n|,))`,
  ].join('|'),
  'gi',
)

const POLITE = '(?:(?:นะ)?(?:คะ|ค่ะ|ค่า|ค้า|ครับผม|ครับ|คับ|คัฟ|ค้าบ|คร้าบ|จ้า|จ้ะ|จ๊ะ|จ้าา)|นะ|ด้วย|หน่อย)'
const POLITE_START = new RegExp(`^(?:\\s|${POLITE}(?![ก-ฮ]))+`)
const POLITE_END = new RegExp(`(?:\\s|${POLITE})+$`)
const ORDER_VERB = /(?:ขอ)?สั่ง(?:ซื้อ|เป็น)?|(?<!ค)รับ(?:เป็น)?|เอา(?:เป็น)?|อยากได้|ต้องการ|จอง|ขอ(?![งนบ])|เพิ่ม/g
const LEAD = /^(?:[\s:：•*=–-]|\d{1,2}[.)](?!\d)|และ|กับ|แล้วก็|รายการ|สินค้า|ออเดอร์|order(?![a-z]))+/i

function stripPolite(text: string): string {
  return text.replace(POLITE_START, '').replace(POLITE_END, '').trim()
}

function cleanItemName(text: string): string {
  let name = text
  const verbs = [...name.matchAll(ORDER_VERB)]
  const last = verbs.at(-1)
  if (last) name = name.slice(last.index + last[0].length)
  let previous
  do {
    previous = name
    name = stripPolite(name).replace(LEAD, '')
  } while (name !== previous)
  return name.replace(/(?:\s|จำนวน|อย่างละ|[:：=–-])+$/, '').trim()
}

function toQuantity(text: string): number {
  return text === 'เดียว' ? 1 : (NUMBER_WORDS[text] ?? Number(text))
}

function takeItems(text: string): [items: OrderItem[], rest: string] {
  const items: OrderItem[] = []
  let rest = ''
  let cursor = 0
  for (const match of text.matchAll(ITEM)) {
    const groups = match.groups!
    const quantity = toQuantity(groups.q1 ?? groups.q2 ?? groups.q3 ?? groups.q4!)
    if (!(quantity > 0)) continue

    // ชื่อสินค้าอยู่หน้าจำนวน ย้อนไปถึงต้นบรรทัด จุลภาค หรือสินค้าก่อนหน้า
    const before = text.slice(cursor, match.index)
    const start = Math.max(before.lastIndexOf('\n'), before.lastIndexOf(',')) + 1
    items.push({
      name: cleanItemName(before.slice(start)),
      quantity,
      unit: groups.u1 ?? groups.u2 ?? groups.u3 ?? '',
    })
    rest += `${before.slice(0, start)}\n`
    cursor = match.index + match[0].length
  }
  return [items, rest + text.slice(cursor)]
}

// ---------- ที่อยู่ ----------

const PROVINCES =
  'กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\\.?|กระบี่|กาญจนบุรี|กาฬสินธุ์|กำแพงเพชร|ขอนแก่น|จันทบุรี|ฉะเชิงเทรา|ชลบุรี|ชัยนาท|ชัยภูมิ|ชุมพร|เชียงราย|เชียงใหม่|ตรัง|ตราด|ตาก|นครนายก|นครปฐม|นครพนม|นครราชสีมา|โคราช|นครศรีธรรมราช|นครสวรรค์|นนทบุรี|นราธิวาส|น่าน|บึงกาฬ|บุรีรัมย์|ปทุมธานี|ประจวบคีรีขันธ์|ปราจีนบุรี|ปัตตานี|พระนครศรีอยุธยา|อยุธยา|พะเยา|พังงา|พัทลุง|พิจิตร|พิษณุโลก|เพชรบุรี|เพชรบูรณ์|แพร่|ภูเก็ต|มหาสารคาม|มุกดาหาร|แม่ฮ่องสอน|ยโสธร|ยะลา|ร้อยเอ็ด|ระนอง|ระยอง|ราชบุรี|ลพบุรี|ลำปาง|ลำพูน|เลย|ศรีสะเกษ|สกลนคร|สงขลา|สตูล|สมุทรปราการ|สมุทรสงคราม|สมุทรสาคร|สระแก้ว|สระบุรี|สิงห์บุรี|สุโขทัย|สุพรรณบุรี|สุราษฎร์ธานี|สุรินทร์|หนองคาย|หนองบัวลำภู|อ่างทอง|อำนาจเจริญ|อุดรธานี|อุตรดิตถ์|อุทัยธานี|อุบลราชธานี'

// คำที่อาจอยู่กลางชื่อสินค้า เช่น "ขนมชั้น" นับเป็นที่อยู่เฉพาะเมื่อไม่มีอักษรไทยนำหน้า
const PLACE = new RegExp(
  `(?:บ้านเลขที่|หมู่บ้าน|ซอย|ถนน|ตำบล|แขวง|อำเภอ|เขต|จังหวัด|(?<![${THAI}])(?:หมู่ที่|หมู่|คอนโด|อาคาร|ตึก|ชั้น|ห้อง|หอพัก|[มซถตอจ]\\.))\\s*[^\\s,]+`,
  'g',
)
const PROVINCE = new RegExp(`(?<![${THAI}])(?:${PROVINCES})(?![${THAI}])`, 'g')
const POSTCODE = /(?<!\d)[1-9]\d{4}(?!\d)(?!\s*(?:บาท|฿))/g
const ADDRESS_LABEL =
  /(?:ที่อยู่(?:จัดส่ง|ในการจัดส่ง|สำหรับจัดส่ง)?|(?:จัด)?ส่ง(?:มา|ไป)?(?:ที่|ตาม)(?:อยู่)?(?!ไหน))[^\S\n]*[:：-]?/g
const HOUSE_NUMBER = new RegExp(`(?<![\\d/])\\d{1,4}(?:/\\d{1,4})?(?![\\d/])(?!\\s*${UNIT})(?!\\s*[.)])`, 'g')

type Span = { start: number; end: number }

function spans(text: string, pattern: RegExp): Span[] {
  return [...text.matchAll(pattern)].map((match) => ({ start: match.index, end: match.index + match[0].length }))
}

function takeAddress(text: string): [address: string, rest: string] {
  const places = spans(text, PLACE)
  const provinces = spans(text, PROVINCE)
  const postcodes = spans(text, POSTCODE)
  const label = spans(text, ADDRESS_LABEL)[0]
  const evidence = [...places, ...provinces, ...postcodes].sort((a, b) => a.start - b.start)
  // คำเดียวลอย ๆ เช่น "ส่งเชียงใหม่" ยังไม่พอเป็นที่อยู่
  if (evidence.length < 2) return ['', text]

  const first = evidence[0]!
  let start = first.start
  // ย้อนไปหาบ้านเลขที่ในบรรทัดเดียวกัน หรือท้ายบรรทัดก่อนหน้า
  const windowStart = Math.max(0, first.start - 60)
  const houseNumbers = spans(text.slice(windowStart, first.start), HOUSE_NUMBER)
  const house = houseNumbers.find(({ start: at }) => {
    const between = text.slice(windowStart + at, first.start)
    return (between.match(/\n/g) ?? []).length <= 1 && !between.includes(',,')
  })
  if (house) start = windowStart + house.start
  // มีชื่อสถานที่ต่อจากคำว่า "ส่งที่" ในบรรทัดเดียวกัน ให้เก็บไว้ด้วย
  if (label && label.end <= start && !text.slice(label.end, start).trim().includes('\n')) {
    const between = text.slice(label.end, start)
    if (!/^\s*\n/.test(between)) start = label.end
  }

  const postcode = postcodes.find((span) => span.start >= start)
  const end = postcode ? postcode.end : evidence.at(-1)!.end
  const address = stripPolite(text.slice(start, end)).replace(/\s+/g, ' ')
  const labelStart = label && label.end <= start ? label.start : start
  const beforeLabel = text.slice(0, labelStart)
  const betweenLabel = label && label.end <= start ? text.slice(label.end, start) : ''
  return [address, `${beforeLabel}\n${betweenLabel}\n${text.slice(end)}`]
}

// ---------- ชื่อผู้รับ ----------

const NAME_LABEL = /(?:ชื่อ(?:ผู้รับ|-?สกุล|\s*นามสกุล)?|ผู้รับ|นามผู้รับ|name)\s*[:：-]?\s*([^\n,]+)/i
const NAME_TITLE = /(?<!ขอบ)(?:คุณ|นางสาว|นาย|นาง|น\.ส\.)\s*[^\n,]+/
const NAME_SHAPE = /^(?:[ก-๙]{2,}|[A-Za-z.'-]{2,})(?:\s+(?:[ก-๙]{2,}|[A-Za-z.'-]{2,})){0,2}$/
const NOT_A_NAME =
  /ขอบคุณ|สวัสดี|ดีค|ส่ง|สั่ง|รับ|เอา|ขอ|ราคา|บาท|สลิป|ร้าน|แม่ค้า|พ่อค้า|แอดมิน|สนใจ|สอบถาม|รอ|ด่วน|พรุ่งนี้|วันนี้|ที่อยู่|เบอร์|โทร|ชื่อ|ตาม|ได้|แล้ว|เหมือนเดิม|จำนวน|รายการ|สินค้า|ออเดอร์|รวม/

function trimName(text: string): string {
  // หยุดที่คำลงท้าย เช่น "ต้นครับ เดี๋ยวส่งที่อยู่ให้" เหลือ "ต้น"
  const words = (text.split(/(?:ครับ|คับ|ค่ะ|คะ|จ้า)(?=\s|$)/)[0] ?? '').trim().split(/\s+/)
  const hasLooseTitle = /^(?:คุณ|นางสาว|นาย|นาง|น\.ส\.)$/.test(words[0] ?? '')
  return words
    .slice(0, hasLooseTitle ? 3 : 2)
    .join(' ')
    .replace(/[:：,\-–]+$/, '')
}

function findName(rest: string): string {
  const labelled = rest.match(NAME_LABEL)?.[1]
  if (labelled) return trimName(labelled)
  const titled = rest.match(NAME_TITLE)?.[0]
  if (titled) return trimName(titled)

  const candidates = rest
    .split(/[\n,]+/)
    .map((line) => stripPolite(line))
    .filter((line) => line.length <= 40 && NAME_SHAPE.test(line) && !NOT_A_NAME.test(line))
  // ชื่อที่มีนามสกุลน่าเชื่อกว่าคำเดี่ยว
  return candidates.find((line) => line.includes(' ')) ?? candidates[0] ?? ''
}

// ---------- รวม ----------

/** แยกข้อมูลด้วยกฎ ช่องที่ไม่แน่ใจจะเว้นว่างไว้ให้คนเติม */
export function extractOrder(text: string): OrderFields {
  const [phone, withoutPhone] = takePhone(normalize(text))
  const [payment, withoutPayment] = takePayment(withoutPhone)
  const [address, withoutAddress] = takeAddress(withoutPayment)
  const [items, rest] = takeItems(withoutAddress)
  const name = phone || address ? findName(rest) : ''
  return { name, phone, address, items, payment }
}

/** ข้อความนี้เริ่มออเดอร์ใหม่ได้ไหม */
export function startsOrder(text: string, fields: OrderFields): boolean {
  if (fields.phone) return fields.items.length > 0 || fields.address !== ''
  if (isQuestion(text)) return false
  if (fields.items.length === 0) return false
  return fields.address !== '' || normalize(text).search(ORDER_VERB) >= 0
}

/** ข้อความนี้เติมออเดอร์ที่ร่างค้างอยู่ได้ไหม */
export function continuesOrder(text: string, fields: OrderFields): boolean {
  if (fields.phone || fields.address) return true
  return !isQuestion(text) && (fields.items.length > 0 || fields.payment !== '')
}

/** เติมเฉพาะช่องที่ยังว่าง ไม่ทับค่าที่มีอยู่หรือที่คนแก้ไว้ */
export function fillEmpty(current: OrderFields, extra: OrderFields): OrderFields {
  return {
    name: current.name || extra.name,
    phone: current.phone || extra.phone,
    address: current.address || extra.address,
    items: current.items.length > 0 ? current.items : extra.items,
    payment: current.payment || extra.payment,
  }
}

const FIELD_LABELS = { name: 'ชื่อผู้รับ', phone: 'เบอร์โทร', address: 'ที่อยู่', items: 'สินค้า', payment: 'วิธีจ่าย' }

/** รายชื่อช่องที่ยังไม่ครบ */
export function missingFields(fields: OrderFields): string[] {
  const missing: string[] = []
  if (!fields.name) missing.push(FIELD_LABELS.name)
  if (!normalizePhone(fields.phone)) missing.push(FIELD_LABELS.phone)
  if (!fields.address) missing.push(FIELD_LABELS.address)
  if (fields.items.length === 0 || fields.items.some((item) => !item.name || !(item.quantity > 0))) {
    missing.push(FIELD_LABELS.items)
  }
  if (!fields.payment) missing.push(FIELD_LABELS.payment)
  return missing
}

export function formatItem(item: OrderItem): string {
  return [item.name || '(ไม่ทราบชื่อสินค้า)', item.quantity, item.unit].filter(Boolean).join(' ')
}
