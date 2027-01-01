/**
 * ลองระบบโดยไม่ต้องมี key ใด ๆ
 * เปิดแอปในเครื่องด้วยค่าชั่วคราว แล้วส่งข้อความตัวอย่างที่ลงลายเซ็นเหมือนที่ Zernio ส่งมา
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { getEvent, listOrders, openDatabase, setSetting, type EventRow } from '../lib/db.ts'
import { loadSample } from '../lib/sample.ts'
import { formatPhone, PAYMENT_LABELS } from '../lib/format.ts'
import { formatItem, missingFields } from '../lib/order.ts'
import { sign } from '../lib/signature.ts'
import { addHistory } from './demo-history.ts'
import { startFakeZernio } from './fake-zernio.ts'

const PORT = process.env.PORT || '3000'
const BASE = `http://127.0.0.1:${PORT}`
const DATABASE_FILE = path.resolve('data/demo.db')
const SECRET = `whsec_${randomBytes(32).toString('base64')}`
const PASSWORD = randomBytes(6).toString('base64url')
const RUN = randomBytes(4).toString('hex')
const once = process.argv.includes('--once')

type Sample = { title: string; chat: string; from: string; text: string; standby?: boolean; staff?: boolean }

const SAMPLES: Sample[] = [
  { title: 'ถามสองเรื่องที่ตั้งคำตอบไว้', chat: 'a', from: 'ฝน สมมุติ', text: 'ค่าส่งเท่าไหร่คะ กี่วันถึง' },
  { title: 'พิมพ์ผิดก็ตอบได้', chat: 'a', from: 'ฝน สมมุติ', text: 'ร้านอยุ่ไหนอะ' },
  { title: 'ขอดูสินค้า', chat: 'f', from: 'ใบไม้ สมมุติ', text: 'มีอะไรขายบ้างคะ' },
  { title: 'แอดมินพิมพ์คำสั่งลัดในแชท', chat: 'f', from: 'แอดมิน', text: 'Kbank', staff: true },
  { title: 'เรื่องที่ต้องให้คนตอบ', chat: 'g', from: 'เมฆ สมมุติ', text: 'ของอยู่ไหนแล้วคะ' },
  { title: 'คำถามที่ไม่ได้ตั้งคำตอบไว้', chat: 'b', from: 'ลม สมมุติ', text: 'ทำกล่องของขวัญใส่ชื่อเพื่อนได้ไหมครับ' },
  {
    title: 'สั่งในข้อความเดียว',
    chat: 'c',
    from: 'Manee S.',
    text: 'เอาช็อกชิป2กล่องมัทฉะ 1 กล่องนะคะ ชื่อ มานี รักเรียน โทร0812345678 ที่อยู่ 12 ซอยสุขใจ ถนนพหลโยธิน แขวงจตุจักร เขตจตุจักร กรุงเทพ 10900 เก็บปลายทางค่ะ',
  },
  { title: 'สั่งแบบทยอยส่ง (1)', chat: 'd', from: 'ปิติ สมมุติ', text: 'รับเลมอน ๓ กล่องครับ' },
  {
    title: 'สั่งแบบทยอยส่ง (2)',
    chat: 'd',
    from: 'ปิติ สมมุติ',
    text: 'ปิติ ใจกล้า\n๕๕ หมู่ ๒ ต.สุเทพ อ.เมือง\nเชียงใหม่ ๕๐๒๐๐\nโทร. ๐๘๖-๕๕๕-๑๒๓๔',
  },
  { title: 'แชทที่แอปอื่นดูแลอยู่', chat: 'e', from: 'ดาว สมมุติ', text: 'ค่าส่งเท่าไหร่คะ', standby: true },
]

function envelope(eventId: string, sample: Sample): string {
  return JSON.stringify({
    id: eventId,
    type: sample.staff ? 'message.sent' : 'message.received',
    apiVersion: 2,
    createdAt: new Date().toISOString(),
    data: {
      sender: { id: `demo-${sample.chat}`, name: sample.from },
      metadata: { standby: sample.standby ?? false },
      object: {
        id: `mid-${eventId}`,
        conversationId: `demo-chat-${RUN}-${sample.chat}`,
        accountId: 'demo-account',
        platform: 'facebook',
        direction: sample.staff ? 'outgoing' : 'incoming',
        message: sample.text,
        senderName: sample.from,
        attachments: [],
      },
    },
  })
}

async function post(eventId: string, body: string, secret = SECRET): Promise<{ status: number; outcome: string }> {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const response = await fetch(`${BASE}/api/zernio`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'webhook-id': eventId,
      'webhook-timestamp': timestamp,
      'webhook-signature': sign(secret, eventId, timestamp, body),
    },
    body,
  })
  const { outcome } = (await response.json()) as { outcome: string }
  return { status: response.status, outcome }
}

// สั่งซ้ำระหว่างที่ demo เปิดอยู่ ให้บอกลิงก์เดิม และห้ามล้างข้อมูลที่กำลังใช้
const RUNNING_FILE = path.resolve('data/demo.json')

async function findRunning(): Promise<{ url: string; password: string } | null> {
  try {
    const running = JSON.parse(readFileSync(RUNNING_FILE, 'utf8')) as { url: string; password: string }
    return (await fetch(`${running.url}/api/health`, { signal: AbortSignal.timeout(3000) })).ok ? running : null
  } catch {
    return null
  }
}

const running = await findRunning()
if (running) {
  console.log(`\nหลังร้านเปิดอยู่แล้ว: ${running.url}\nรหัสผ่านสำหรับรอบนี้: ${running.password}\nกด Ctrl+C ในหน้าต่างที่เปิดไว้เพื่อปิด แล้วค่อยสั่งใหม่ถ้าอยากเริ่มจากต้น\n`)
  process.exit(0)
}

for (const suffix of ['', '-shm', '-wal']) rmSync(DATABASE_FILE + suffix, { force: true })

// ร้านคุกกี้ตัวอย่าง และ Zernio จำลองสำหรับลองหน้าเชื่อมเพจ
process.env.DATABASE_FILE = DATABASE_FILE
const db = openDatabase(DATABASE_FILE)
loadSample(db)
await addHistory(db)
const draftsBefore = new Set(listOrders(db, 'draft').map((order) => order.id))
const confirmedBefore = listOrders(db, 'confirmed').length
const newDrafts = () => listOrders(db, 'draft').filter((order) => !draftsBefore.has(order.id))
const zernio = await startFakeZernio()

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', PORT], {
  // ค่าว่างทับค่าใน .env เพื่อให้ demo ไม่ส่งข้อความจริงและไม่เรียก Claude แม้ตั้ง key ไว้แล้ว
  env: {
    ...process.env,
    ADMIN_PASSWORD: PASSWORD,
    ZERNIO_WEBHOOK_SECRET: '',
    ZERNIO_API_KEY: '',
    ZERNIO_API_BASE: zernio.base,
    PUBLIC_URL: '',
    ANTHROPIC_API_KEY: '',
    DATABASE_FILE,
    NEXT_TELEMETRY_DISABLED: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let appLog = ''
let ready = false
for (const stream of [app.stdout, app.stderr]) {
  stream.on('data', (chunk: Buffer) => {
    appLog += chunk
    if (ready && !once) process.stdout.write(chunk)
  })
}
const stop = () => {
  app.kill('SIGTERM')
  if (ready) rmSync(RUNNING_FILE, { force: true })
}
process.on('exit', stop)
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0))
app.on('exit', (code) => {
  if (!ready) {
    const other = appLog.match(/Another next dev server is already running[\s\S]*?(http:\/\/\S+)/)?.[1]
    console.error(
      other
        ? `แอปในโฟลเดอร์นี้เปิดอยู่แล้วที่ ${other} ปิดตัวนั้นก่อน (กด Ctrl+C ในหน้าต่างที่เปิดไว้) แล้วสั่งใหม่`
        : `เปิดแอปไม่สำเร็จ ถ้าพอร์ต ${PORT} ไม่ว่าง ลอง PORT=3100 npm run demo\n\n${appLog}`,
    )
    process.exit(code || 1)
  }
})

async function waitUntilReady(): Promise<void> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      if (appLog.includes('Ready') && (await fetch(`${BASE}/login`)).ok) return
    } catch {
      // แอปยังเปิดไม่เสร็จ
    }
    await sleep(300)
  }
  throw new Error(`รอแอปเกิน 60 วินาที\n${appLog}`)
}

const problems: string[] = []
function check(passed: boolean, description: string): void {
  console.log(`  ${passed ? '✓' : '✗'} ${description}`)
  if (!passed) problems.push(description)
}

console.log('กำลังเปิดแอปในเครื่อง...')
await waitUntilReady()
ready = true
writeFileSync(RUNNING_FILE, JSON.stringify({ url: `http://localhost:${PORT}`, password: PASSWORD }), { mode: 0o600 })
// secret ชั่วคราวสำหรับข้อความตัวอย่าง ลบออกหลังส่งครบ หน้าเชื่อมเพจจึงเริ่มจากยังไม่เชื่อม
setSetting(db, 'webhookSecret', SECRET)

async function finished(eventId: string): Promise<EventRow> {
  for (let i = 0; i < 100; i += 1) {
    const event = getEvent(db, eventId)
    if (event && event.status !== 'queued' && event.status !== 'working') return event
    await sleep(100)
  }
  throw new Error(`ข้อความ ${eventId} ทำงานไม่เสร็จ`)
}

for (const [index, sample] of SAMPLES.entries()) {
  const eventId = `evt_demo_${RUN}_${index + 1}`
  const { outcome } = await post(eventId, envelope(eventId, sample))
  console.log(`\n${sample.title}\n  ${sample.from}: ${sample.text.replaceAll('\n', '\n    ')}`)
  if (sample.standby) {
    check(outcome === 'ignored', 'บอทไม่ยุ่งกับแชทนี้')
    continue
  }
  const event = await finished(eventId)
  if (event.status === 'printed') console.log(`  บอทจะตอบ (ยังไม่ส่งจริง): ${event.detail.replaceAll('\n\n', '\n    ')}`)
  else if (event.status === 'person') console.log('  บอทไม่ตอบ รอคนตอบ')
  else console.log(`  ${event.detail}`)
}

console.log('\nออเดอร์ที่ร่างไว้ รอคนตรวจ')
for (const order of newDrafts().reverse()) {
  const missing = missingFields(order)
  console.log(`  ออเดอร์ ${order.id}: ${order.items.map(formatItem).join(', ')}`)
  console.log(`    ${order.name || '(ไม่มีชื่อ)'} ${formatPhone(order.phone)} · ${PAYMENT_LABELS[order.payment]}`)
  console.log(`    ${order.address || '(ไม่มีที่อยู่)'}`)
  if (missing.length > 0) console.log(`    ยังขาด: ${missing.join(', ')}`)
}

console.log('\nตรวจความปลอดภัยของ webhook')
const firstId = `evt_demo_${RUN}_1`
const firstBody = envelope(firstId, SAMPLES[0]!)
check((await post(firstId, firstBody)).outcome === 'duplicate', 'ข้อความที่ส่งมาซ้ำ ไม่ตอบซ้ำ')
check((await post(firstId, firstBody, 'whsec_d3Jvbmc=')).status === 400, 'ลายเซ็นปลอม ไม่รับ')
for (const key of ['webhookSecret', 'lastMessageAt']) setSetting(db, key, '')
check((await fetch(`${BASE}/orders.csv`)).status === 401, 'ไม่มีรหัสผ่าน ดาวน์โหลดออเดอร์ไม่ได้')
check(newDrafts().length === 2, 'ได้ร่างออเดอร์ 2 รายการ')
check(listOrders(db, 'confirmed').length === confirmedBefore, 'ไม่มีออเดอร์ที่ยืนยันเอง')

if (problems.length > 0) {
  console.error(`\nมี ${problems.length} ข้อที่ไม่ผ่าน`)
  process.exit(1)
}
if (once) process.exit(0)
console.log(`
เปิดหลังร้าน: http://localhost:${PORT}
รหัสผ่านสำหรับรอบนี้: ${PASSWORD}
ลองหน้าเชื่อมเพจได้ด้วย key: sk_demo (ต่อกับ Zernio จำลอง ไม่ส่งหาใคร)
กด Ctrl+C เพื่อปิด
`)
