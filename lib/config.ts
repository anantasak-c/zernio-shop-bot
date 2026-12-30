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
export function checkConfig(): string[] {
  adminPassword()
  loadFaq()
  const warnings: string[] = []
  if (!process.env.ZERNIO_WEBHOOK_SECRET) {
    warnings.push('ยังไม่มี ZERNIO_WEBHOOK_SECRET: แอปจะยังไม่รับข้อความจาก Zernio')
  }
  if (!process.env.ZERNIO_API_KEY) {
    warnings.push('ยังไม่มี ZERNIO_API_KEY: คำตอบจะพิมพ์ออกหน้าจอ ไม่ส่งหาลูกค้า')
  }
  return warnings
}
