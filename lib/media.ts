import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { databaseFile } from './db.ts'
import { ContentError, isMediaName } from './shop.ts'

const MAX_BYTES = 1_500_000

/** รูปอยู่ข้างไฟล์ฐานข้อมูล สำรองโฟลเดอร์เดียวได้ครบ */
export function mediaFolder(): string {
  return path.join(path.dirname(databaseFile()), 'media')
}

/** รับเฉพาะ JPEG จริง หน้าเว็บแปลงและย่อรูปให้ก่อนส่งมาแล้ว */
export function saveMedia(bytes: Buffer): string {
  const isJpeg = bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (!isJpeg) throw new ContentError('ไฟล์นี้ไม่ใช่รูปที่ใช้ได้ ลองใช้ไฟล์ JPG หรือ PNG')
  if (bytes.length > MAX_BYTES) throw new ContentError('รูปใหญ่เกินไป ลองใช้รูปที่เล็กลง')
  const name = `${randomBytes(12).toString('hex')}.jpg`
  mkdirSync(mediaFolder(), { recursive: true })
  writeFileSync(path.join(mediaFolder(), name), bytes)
  return name
}

/** คืน null เมื่อชื่อไม่ถูกต้องหรือไม่มีไฟล์ ชื่อที่ผ่านมี a-f 0-9 เท่านั้น จึงออกนอกโฟลเดอร์ไม่ได้ */
export function readMedia(name: string): Buffer | null {
  if (!isMediaName(name)) return null
  const file = path.join(mediaFolder(), name)
  return existsSync(file) ? readFileSync(file) : null
}
