import { describe, type OutMessage } from './catalog.ts'
import { getConnection } from './connection.ts'
import { database } from './db.ts'
import { sendMessage, toRequest } from './zernio.ts'

export type ReplyResult = { status: 'sent' } | { status: 'printed' } | { status: 'failed'; reason: string }
export type SendReply = (conversationId: string, message: OutMessage, key: string) => Promise<ReplyResult>

/** ส่งคำตอบกลับในแชทเดิม ถ้ายังไม่เปิดให้ตอบจริงจะพิมพ์บนจอแทน */
export const sendReply: SendReply = async (conversationId, message, key) => {
  const { apiKey, live, publicUrl } = getConnection(database())
  if (!apiKey || !live) {
    console.log(`\n[ยังไม่ส่งจริง] ตอบแชท ${conversationId}\n${describe(message)}\n`)
    return { status: 'printed' }
  }
  if (typeof message !== 'string' && !publicUrl) {
    return { status: 'failed', reason: 'ส่งรูปไม่ได้เพราะยังไม่รู้ที่อยู่เว็บของแอป กดเชื่อมเพจในหน้า "เชื่อมเพจ" หรือตั้ง PUBLIC_URL' }
  }
  return sendMessage(apiKey, toRequest(conversationId, message, publicUrl), key)
}
