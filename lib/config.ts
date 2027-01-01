import type { DatabaseSync } from 'node:sqlite'
import { getConnection } from './connection.ts'
import { loadFaq } from './faq.ts'

const MIN_PASSWORD_LENGTH = 8

export function adminPassword(): string {
  const password = process.env.ADMIN_PASSWORD ?? ''
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `ยังไม่ได้ตั้ง ADMIN_PASSWORD ใน .env (อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร) หน้าตรวจออเดอร์มีข้อมูลลูกค้า แอปจึงไม่เริ่มทำงานถ้าไม่มีรหัส`,
    )
  }
  return password
}

/** ตรวจค่าที่จำเป็นตอนเปิดแอป คืนรายการคำเตือนที่ไม่ทำให้แอปหยุด */
export function checkConfig(db: DatabaseSync): string[] {
  adminPassword()
  loadFaq()
  const warnings: string[] = []
  const { secret, apiKey, live } = getConnection(db)
  if (!secret) warnings.push('ยังไม่ได้เชื่อมเพจ: เปิดหน้า "เชื่อมเพจ" ในแอปเพื่อเริ่ม')
  else if (!apiKey || !live) warnings.push('บอทยังไม่ตอบจริง: คำตอบจะพิมพ์ออกหน้าจอ ไม่ส่งหาลูกค้า')
  return warnings
}
