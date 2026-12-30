import assert from 'node:assert/strict'
import { test } from 'node:test'
import { csvCell, ordersToCsv } from '../lib/csv.ts'
import type { Order } from '../lib/db.ts'
import { checkPassword, createSession, isValidSession, SESSION_SECONDS } from '../lib/session.ts'

test('CSV กันข้อความที่โปรแกรมตารางจะมองเป็นสูตร', () => {
  for (const value of ['=1+1', '+66812345678', '-5', '@SUM(A1)', ' =1+1', '\t=1', '＝1']) {
    assert.ok(csvCell(value).startsWith(`"'`), value)
  }
  assert.equal(csvCell('เขาพูดว่า "ดี", จริง'), '"เขาพูดว่า ""ดี"", จริง"')
  assert.equal(csvCell('99/1 ม.3'), '"99/1 ม.3"')
})

test('CSV มี BOM และเบอร์โทรที่ขึ้นต้นด้วย 0 ไม่หาย', () => {
  const order: Order = {
    id: 7, version: 1, conversationId: 'c', platform: 'instagram', senderName: '=cmd()', sourceText: '',
    name: 'มานี รักเรียน', phone: '0812345678', address: '9 ถ.สุขใจ',
    items: [{ name: 'คุกกี้เนย', quantity: 2, unit: 'กล่อง' }, { name: 'กราโนล่า', quantity: 1, unit: 'ถุง' }],
    payment: 'cod', readBy: 'rules', status: 'confirmed', createdAt: 0, updatedAt: 0, confirmedAt: 0,
  }
  const csv = ordersToCsv([order])
  assert.ok(csv.startsWith('\uFEFF"เลขออเดอร์"'))
  assert.ok(csv.includes('"081-234-5678"'))
  assert.ok(csv.includes('"คุกกี้เนย 2 กล่อง, กราโนล่า 1 ถุง","เก็บเงินปลายทาง","Instagram","\'=cmd()"'))
})

test('session ใช้ได้จนหมดอายุ และใช้ไม่ได้เมื่อเปลี่ยนรหัสหรือถูกแก้', () => {
  const token = createSession('password-one', 0)
  assert.equal(isValidSession('password-one', token, 1), true)
  assert.equal(isValidSession('password-two', token, 1), false)
  assert.equal(isValidSession('password-one', token, SESSION_SECONDS * 1000), false)
  assert.equal(isValidSession('password-one', token.replace(/^\d+/, '99999999999999'), 1), false)
  assert.equal(isValidSession('password-one', undefined, 1), false)
})

test('ใส่รหัสผิดครบ 10 ครั้งแล้วล็อก 10 นาที', () => {
  for (let i = 0; i < 10; i += 1) assert.equal(checkPassword('correct-one', 'wrong', i), 'wrong')
  assert.equal(checkPassword('correct-one', 'correct-one', 11), 'locked')
  assert.equal(checkPassword('correct-one', 'correct-one', 11 * 60 * 1000), 'ok')
})
