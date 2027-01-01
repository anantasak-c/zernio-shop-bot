import { readMedia } from '../../../lib/media.ts'

/** เปิดได้โดยไม่ต้องล็อกอิน เพราะ Facebook ต้องมาดึงรูปไปแสดงในแชท ชื่อไฟล์สุ่มและไม่มีหน้ารวมรายชื่อ */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const bytes = readMedia((await params).name)
  if (!bytes) return new Response('ไม่พบรูป', { status: 404 })
  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}
