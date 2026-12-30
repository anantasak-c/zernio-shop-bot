import { isLoggedIn } from '../../lib/auth.ts'
import { ordersToCsv } from '../../lib/csv.ts'
import { database, listOrders } from '../../lib/db.ts'

export async function GET(): Promise<Response> {
  if (!(await isLoggedIn())) return new Response('ต้องเข้าระบบก่อน', { status: 401 })
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
  return new Response(ordersToCsv(listOrders(database(), 'confirmed')), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="orders-${today}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
