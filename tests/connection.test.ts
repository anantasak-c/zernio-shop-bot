import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createServer, type Server } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { checkPublicUrl, connectPage, disconnect, getConnection, saveKey, sendTest, setLive } from '../lib/connection.ts'
import { getEvent, openDatabase } from '../lib/db.ts'
import { readSample } from '../lib/sample.ts'
import { changeDraft, publish } from '../lib/shop.ts'
import { receiveWebhook } from '../lib/webhook.ts'
import { toRequest } from '../lib/zernio.ts'
import { startFakeZernio, type FakeHook, type FakeZernio } from '../scripts/fake-zernio.ts'

let zernio: FakeZernio
let app: Server
let appUrl = ''
let db: DatabaseSync

before(async () => {
  zernio = await startFakeZernio()
  process.env.ZERNIO_API_BASE = zernio.base
  app = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    const result = receiveWebhook(db, getConnection(db).secret, new Headers(request.headers as Record<string, string>), body)
    response.writeHead(result.httpStatus).end(JSON.stringify(result))
  })
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
  appUrl = `http://127.0.0.1:${(app.address() as { port: number }).port}`
})
after(async () => {
  app.close()
  await zernio.close()
  delete process.env.ZERNIO_API_BASE
})
beforeEach(() => {
  db = openDatabase(':memory:')
  zernio.hooks.clear()
  changeDraft(db, readSample)
  publish(db)
})

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 50 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 20))
  assert.ok(check())
}

const connect = async (pageId = 'acc_cookie') => {
  await saveKey(db, 'sk_demo')
  await connectPage(db, pageId, appUrl)
  return [...zernio.hooks.values()][0]!
}
const chat = (text: string, extra = {}) => ({
  sender: { id: 'u1', name: 'ลูกค้าสมมุติ' },
  object: { conversationId: 'c1', accountId: 'acc_cookie', platform: 'facebook', message: text, ...extra },
})
const lastEvent = () => db.prepare('SELECT * FROM events ORDER BY receivedAt DESC LIMIT 1').get()

test('key ผิดหรือมีอักษรแปลกติดมา ไม่ถูกบันทึกและบอกวิธีแก้', async () => {
  await assert.rejects(saveKey(db, 'sk_wrong'), /API key ไม่ถูกต้อง/)
  await assert.rejects(saveKey(db, 'sk_ demo'), /ช่องว่าง/)
  await assert.rejects(saveKey(db, '  '), /วาง API key ก่อน/)
  assert.equal(getConnection(db).apiKey, '')
  assert.deepEqual((await saveKey(db, ' sk_demo ')).map((page) => [page.id, page.ready]), [
    ['acc_cookie', true], ['acc_lost', false], ['acc_ig', true],
  ])
})

test('บัญชีที่ยังไม่มีเพจได้รายการว่าง ไม่ใช่ข้อผิดพลาด', async () => {
  assert.deepEqual(await saveKey(db, 'sk_empty'), [])
})

test('ต่อ Zernio ไม่ได้ บอกว่าเป็นเรื่องอินเทอร์เน็ต', async () => {
  process.env.ZERNIO_API_BASE = 'http://127.0.0.1:1/v2'
  await assert.rejects(saveKey(db, 'sk_demo'), /ต่อ Zernio ไม่ได้/)
  process.env.ZERNIO_API_BASE = zernio.base
})

test('key ที่อ่านได้อย่างเดียว เพจที่หลุด และเพจที่ไม่มี เชื่อมไม่ได้', async () => {
  await saveKey(db, 'sk_readonly')
  await assert.rejects(connectPage(db, 'acc_cookie', appUrl), /สิทธิ์ไม่พอ/)
  await saveKey(db, 'sk_demo')
  await assert.rejects(connectPage(db, 'acc_lost', appUrl), /หลุดจาก Zernio/)
  await assert.rejects(connectPage(db, 'nope', appUrl), /เลือกเพจก่อน/)
  assert.equal(zernio.hooks.size, 0)
  assert.equal(getConnection(db).page, null)
})

test('เชื่อมแล้ว Zernio เรียกแอปถึงจริง และบอทยังไม่ตอบจนกว่าจะเปิดสวิตช์', async () => {
  const hook = await connect()
  assert.deepEqual([hook.accountIds, hook.events], [['acc_cookie'], ['message.received', 'message.sent']])
  await until(() => getConnection(db).lastTestAt > 0)
  assert.equal(getConnection(db).live, false)
  setLive(db, true)
  assert.equal(getConnection(db).live, true)
  await sendTest(db)
  await until(() => getConnection(db).lastTestAt > 0)
})

test('กดเชื่อมซ้ำแก้ webhook เดิม เปลี่ยนเพจแล้วปิดสวิตช์ให้ และสร้างใหม่ถ้าตัวเดิมถูกลบ', async () => {
  const first = await connect()
  setLive(db, true)
  await connect()
  assert.equal(zernio.hooks.size, 1)
  assert.equal(getConnection(db).live, true)
  assert.equal(getConnection(db).secret, first.secret)
  await connect('acc_ig')
  assert.equal(zernio.hooks.size, 1)
  assert.equal(getConnection(db).live, false)
  zernio.hooks.clear()
  const again = await connect()
  assert.equal(getConnection(db).webhookId, again.id)
  assert.equal(getConnection(db).secret, again.secret)
})

test('เลิกเชื่อมลบ webhook และ key ออกหมด', async () => {
  await connect()
  await disconnect(db)
  assert.equal(zernio.hooks.size, 0)
  const connection = getConnection(db)
  assert.deepEqual([connection.apiKey, connection.secret, connection.page, connection.live], ['', '', null, false])
})

test('ที่อยู่ในเครื่องหรือไม่ใช่ https ใช้กับ Zernio จริงไม่ได้', () => {
  const base = process.env.ZERNIO_API_BASE
  delete process.env.ZERNIO_API_BASE
  for (const url of ['http://localhost:3000', 'https://127.0.0.1', 'https://192.168.1.5', 'https://my-mac.local']) {
    assert.throws(() => checkPublicUrl(url), /อยู่ในเครื่อง/, url)
  }
  assert.throws(() => checkPublicUrl('http://shop.example.com'), /https/)
  assert.throws(() => checkPublicUrl('shop'), /ไม่ถูกต้อง/)
  assert.equal(checkPublicUrl(' https://shop.example.com/connect?x=1 '), 'https://shop.example.com')
  process.env.ZERNIO_API_BASE = base
})

test('ค่าใน .env มาก่อน และคนที่ตั้งไว้ตามรุ่นก่อนบอทตอบต่อได้', () => {
  process.env.ZERNIO_API_KEY = 'from-env'
  process.env.ZERNIO_WEBHOOK_SECRET = 'secret-env'
  const connection = getConnection(db)
  assert.deepEqual([connection.apiKey, connection.secret, connection.live, connection.keyFromEnv], ['from-env', 'secret-env', true, true])
  setLive(db, false)
  assert.equal(getConnection(db).live, false)
  delete process.env.ZERNIO_API_KEY
  delete process.env.ZERNIO_WEBHOOK_SECRET
})

test('แอดมินพิมพ์คำสั่งลัดถูกรับ ส่วนข้อความคุยทั่วไปไม่ถูกเก็บ และบอทไม่สั่งตัวเอง', async () => {
  const hook = await connect()
  const staff = (text: string, sentVia: string | null) => zernio.deliver(hook, 'message.sent', chat(text, { direction: 'outgoing', sentVia }))
  assert.equal(await staff('เดี๋ยวแอดมินเช็กให้นะคะ', 'app'), 200)
  assert.equal(await staff('รายการสินค้า', 'api'), 200)
  assert.equal(lastEvent(), undefined)
  await staff('KBANK', null)
  assert.deepEqual([lastEvent()?.kind, lastEvent()?.text], ['staff', 'KBANK'])
})

test('ข้อความจากเพจอื่นไม่ถูกรับ และปุ่มบนการ์ดเก็บค่าที่ติดมา', async () => {
  const hook = await connect()
  await zernio.deliver(hook, 'message.received', chat('ค่าส่ง', { accountId: 'acc_ig' }))
  assert.equal(lastEvent(), undefined)
  await zernio.deliver(hook, 'message.received', { ...chat('สนใจช็อกชิป'), metadata: { postbackPayload: 'product:choco' } })
  assert.equal(lastEvent()?.payload, 'product:choco')
  assert.ok(getConnection(db).lastMessageAt > 0)
})

test('ลายเซ็นปลอมไม่ทำให้ไฟสถานะเปิด', async () => {
  const hook = await connect()
  await until(() => getConnection(db).lastTestAt > 0)
  db.prepare(`DELETE FROM settings WHERE key = 'lastTestAt'`).run()
  const forged: FakeHook = { ...hook, secret: 'whsec_d3Jvbmc=' }
  assert.equal(await zernio.deliver(forged, 'webhook.test', {}, { test: true }), 400)
  assert.equal(getConnection(db).lastTestAt, 0)
  assert.equal(getEvent(db, 'x'), null)
})

test('รูปและการ์ดส่งด้วยที่อยู่เต็ม และ Instagram ไม่มีช่องที่มันไม่รับ', () => {
  const card = { title: 'ก', subtitle: 'ข', image: 'a.jpg', button: 'สนใจก', payload: 'product:1' }
  assert.deepEqual(toRequest('c', { image: 'a.jpg' }, 'https://s'), {
    conversationId: 'c', attachmentUrl: 'https://s/media/a.jpg', attachmentType: 'image',
  })
  const facebook = toRequest('c', { cards: [card], platform: 'facebook' }, 'https://s').template as Record<string, unknown>
  assert.equal(facebook.imageAspectRatio, 'square')
  assert.deepEqual(facebook.elements, [
    { title: 'ก', subtitle: 'ข', imageUrl: 'https://s/media/a.jpg', buttons: [{ type: 'postback', title: 'สนใจก', payload: 'product:1' }] },
  ])
  const instagram = toRequest('c', { cards: [card], platform: 'instagram' }, 'https://s').template as Record<string, unknown>
  assert.ok(!('imageAspectRatio' in instagram))
})
