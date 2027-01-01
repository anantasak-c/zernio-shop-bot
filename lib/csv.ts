import type { Order } from './db.ts'
import { formatPhone, formatTime, PAYMENT_LABELS, platformLabel } from './format.ts'
import { formatItem } from './order.ts'

/**
 * ลูกค้าพิมพ์อะไรก็ได้ลงในช่อง ข้อความที่ขึ้นต้นด้วย = + - @ โปรแกรมตารางจะมองเป็นสูตร
 * จึงใส่ ' นำหน้าให้เป็นข้อความธรรมดา
 */
export function csvCell(value: string): string {
  const safe = /^\s*[=+\-@＝＋－＠]|^[\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

const HEADER = ['เลขออเดอร์', 'ยืนยันเมื่อ', 'ชื่อผู้รับ', 'เบอร์โทร', 'ที่อยู่', 'สินค้า', 'วิธีจ่าย', 'ช่องทาง', 'ชื่อในแชท']

export function ordersToCsv(orders: Order[]): string {
  const rows = orders.map((order) => [
    String(order.id),
    order.confirmedAt ? formatTime(order.confirmedAt) : '',
    order.name,
    formatPhone(order.phone),
    order.address,
    order.items.map(formatItem).join(', '),
    PAYMENT_LABELS[order.payment],
    platformLabel(order.platform),
    order.senderName,
  ])
  // BOM ทำให้ Excel อ่านภาษาไทยถูก
  return `\uFEFF${[HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}
