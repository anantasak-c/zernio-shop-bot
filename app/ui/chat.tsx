import type { OutMessage } from '../../lib/catalog.ts'

export type ChatLine = { from: 'customer' | 'bot'; message: OutMessage }

/** หน้าแชทอย่างที่ลูกค้าเห็น ลูกค้าอยู่ขวา ร้านอยู่ซ้าย */
export function Chat({ lines, empty }: { lines: ChatLine[]; empty?: string }) {
  if (lines.length === 0) return <p className="chat-empty">{empty}</p>
  return (
    <div className="chat">
      {lines.map((line, index) => (
        <Line key={index} {...line} />
      ))}
    </div>
  )
}

function Line({ from, message }: ChatLine) {
  if (typeof message === 'string') return <p className={`bubble ${from}`}>{message}</p>
  if ('image' in message) return <img className="sent-image" src={`/media/${message.image}`} alt="รูปที่บอทส่ง" />
  return (
    <ul className="cards" tabIndex={0} aria-label={`การ์ดสินค้า ${message.cards.length} ใบ เลื่อนดูได้`}>
      {message.cards.map((card) => (
        <li key={card.payload}>
          {card.image ? <img src={`/media/${card.image}`} alt="" /> : <span className="no-image">ยังไม่มีรูป</span>}
          <strong>{card.title || 'ชื่อสินค้า'}</strong>
          <span>{card.subtitle}</span>
          <em>{card.button}</em>
        </li>
      ))}
    </ul>
  )
}
