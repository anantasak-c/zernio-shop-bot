import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto'

export const SESSION_SECONDS = 7 * 24 * 60 * 60

const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 10 * 60 * 1000

let cachedKey: { password: string; key: Buffer } | undefined

function sessionKey(password: string): Buffer {
  if (cachedKey?.password !== password) {
    cachedKey = { password, key: scryptSync(password, 'zernio-shop-bot/session', 32) }
  }
  return cachedKey.key
}

function equal(a: string, b: string): boolean {
  const hash = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(hash(a), hash(b))
}

function signExpiry(password: string, expiresAt: string): string {
  return createHmac('sha256', sessionKey(password)).update(expiresAt).digest('base64url')
}

/** เปลี่ยนรหัสผ่านเมื่อไร คนที่เข้าระบบค้างไว้จะหลุดทั้งหมด */
export function createSession(password: string, now = Date.now()): string {
  const expiresAt = String(now + SESSION_SECONDS * 1000)
  return `${expiresAt}.${signExpiry(password, expiresAt)}`
}

export function isValidSession(password: string, token: string | undefined, now = Date.now()): boolean {
  const [expiresAt, signature] = (token ?? '').split('.')
  if (!expiresAt || !signature || !/^\d+$/.test(expiresAt)) return false
  return equal(signature, signExpiry(password, expiresAt)) && Number(expiresAt) > now
}

let failures: number[] = []

/** นับรวมทุกเครื่อง เพราะที่อยู่ IP หลัง tunnel ปลอมได้ */
export function checkPassword(expected: string, received: string, now = Date.now()): 'ok' | 'wrong' | 'locked' {
  failures = failures.filter((at) => now - at < FAILURE_WINDOW_MS)
  if (failures.length >= MAX_FAILURES) return 'locked'
  if (equal(received, expected)) {
    failures = []
    return 'ok'
  }
  failures.push(now)
  return 'wrong'
}
