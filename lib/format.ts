export const PAYMENT_LABELS = { transfer: 'โอนเงิน', cod: 'เก็บเงินปลายทาง', '': 'ยังไม่ระบุ' } as const

const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp', line: 'LINE', tiktok: 'TikTok', telegram: 'Telegram',
}

/** ตัวอักษรแทนรูป ข้ามสระหน้าและเครื่องหมาย เช่น "เพจ" ได้ "พ" */
export function initial(name: string): string {
  return name.match(/[ก-ฮA-Za-z0-9]/)?.[0]?.toUpperCase() ?? '•'
}

export function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] ?? (platform || 'แชท')
}

const dateTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})

export function formatTime(timestamp: number): string {
  return dateTime.format(timestamp)
}

/** ใส่ขีดในเบอร์ Excel จะได้ไม่ตัดเลข 0 ตัวหน้าทิ้ง */
export function formatPhone(phone: string): string {
  if (/^0\d{9}$/.test(phone)) return `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`
  if (/^0\d{8}$/.test(phone)) return `${phone.slice(0, 2)}-${phone.slice(2, 5)}-${phone.slice(5)}`
  return phone
}
