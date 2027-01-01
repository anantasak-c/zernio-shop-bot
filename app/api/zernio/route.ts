import { after } from 'next/server'
import { getConnection } from '../../../lib/connection.ts'
import { database } from '../../../lib/db.ts'
import { processEvent } from '../../../lib/process.ts'
import { receiveWebhook } from '../../../lib/webhook.ts'

export async function POST(request: Request): Promise<Response> {
  const db = database()
  const result = receiveWebhook(db, getConnection(db).secret, request.headers, await request.text())
  if (result.outcome === 'accepted') {
    const eventId = result.eventId!
    // ตอบ Zernio ก่อน แล้วค่อยทำงานต่อ
    after(() => processEvent(db, eventId))
  }
  if (result.outcome === 'rejected') console.warn(`ไม่รับ webhook: ${result.reason}`)
  return Response.json({ outcome: result.outcome }, { status: result.httpStatus })
}
