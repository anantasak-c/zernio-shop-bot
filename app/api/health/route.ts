import { database } from '../../../lib/db.ts'

export const dynamic = 'force-dynamic'

/** โฮสต์ใช้ตรวจว่าแอปเปิดอยู่และอ่านฐานข้อมูลได้ */
export function GET(): Response {
  database().prepare('SELECT 1').get()
  return Response.json({ ok: true })
}
