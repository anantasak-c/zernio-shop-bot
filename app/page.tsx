import { requireLogin } from '../lib/auth.ts'
import { database, listForPerson, listOrders, type EventRow, type Order } from '../lib/db.ts'
import { formatPhone, formatTime, PAYMENT_LABELS, platformLabel } from '../lib/format.ts'
import { formatItem, missingFields } from '../lib/order.ts'
import { editAgain, logOut, markAnswered, saveOrder } from './actions.ts'

// มีข้อมูลลูกค้า ห้ามสร้างหน้าเก็บไว้ล่วงหน้า
export const dynamic = 'force-dynamic'

const NOTICES: Record<string, { text: string; problem?: boolean }> = {
  saved: { text: 'บันทึกแล้ว ยังไม่ได้ยืนยัน' },
  confirmed: { text: 'ยืนยันแล้ว อยู่ในไฟล์ CSV' },
  cancelled: { text: 'ยกเลิกร่างนี้แล้ว' },
  reopened: { text: 'ดึงกลับมาแก้แล้ว ต้องยืนยันใหม่อีกครั้ง' },
  incomplete: { text: 'บันทึกแล้ว แต่ยังยืนยันไม่ได้เพราะข้อมูลไม่ครบ', problem: true },
  stale: { text: 'ไม่ได้บันทึก เพราะลูกค้าส่งข้อความเพิ่มหรือมีคนแก้ไปก่อน ตรวจข้อมูลล่าสุดด้านล่าง', problem: true },
}

type SearchParams = Promise<{ notice?: string; order?: string }>

export default async function ReviewPage({ searchParams }: { searchParams: SearchParams }) {
  await requireLogin()
  const db = database()
  const drafts = listOrders(db, 'draft')
  const confirmed = listOrders(db, 'confirmed', 50)
  const waiting = listForPerson(db)
  const query = await searchParams
  const notice = NOTICES[query.notice ?? '']

  return (
    <main>
      <header>
        <h1>ตรวจออเดอร์จากแชต</h1>
        <nav>
          <a className="button" href="/">
            ดูข้อมูลล่าสุด
          </a>
          <form action={logOut}>
            <button>ออกจากระบบ</button>
          </form>
        </nav>
      </header>

      {!process.env.ZERNIO_API_KEY && (
        <p className="banner">บอตยังไม่ส่งข้อความหาลูกค้าจริง คำตอบจะพิมพ์ในหน้าต่างที่เปิดแอปไว้</p>
      )}
      {notice && (
        <p className={notice.problem ? 'banner problem' : 'banner'} role="status">
          ออเดอร์ {Number(query.order) || ''}: {notice.text}
        </p>
      )}

      <section>
        <h2>รอตรวจ {drafts.length} ออเดอร์</h2>
        {drafts.length === 0 && <p className="empty">ยังไม่มีออเดอร์ใหม่</p>}
        {drafts.map((order) => (
          <Draft key={`${order.id}-${order.version}`} order={order} />
        ))}
      </section>

      <section>
        <h2>แชตที่รอคนตอบ {waiting.length} ข้อความ</h2>
        {waiting.length === 0 && <p className="empty">ไม่มีข้อความค้าง</p>}
        <ul className="rows">
          {waiting.map((event) => (
            <Waiting key={event.eventId} event={event} />
          ))}
        </ul>
      </section>

      <section>
        <div className="heading">
          <h2>ยืนยันแล้ว</h2>
          {confirmed.length > 0 && (
            <a className="button" href="/orders.csv" download>
              ดาวน์โหลด CSV
            </a>
          )}
        </div>
        {confirmed.length === 0 && <p className="empty">ยังไม่มีออเดอร์ที่ยืนยัน</p>}
        <ul className="rows">
          {confirmed.map((order) => (
            <Confirmed key={order.id} order={order} />
          ))}
        </ul>
      </section>
    </main>
  )
}

function Draft({ order }: { order: Order }) {
  const missing = missingFields(order)
  const field = (name: string) => `${name}-${order.id}`
  const rows = [...order.items, { name: '', quantity: 0, unit: '' }, { name: '', quantity: 0, unit: '' }]
  return (
    <article>
      <div className="source">
        <h3>ออเดอร์ {order.id}</h3>
        <p className="meta">
          {platformLabel(order.platform)} · {order.senderName || 'ไม่ทราบชื่อในแชต'} · {formatTime(order.createdAt)}
        </p>
        <p className="message">{order.sourceText}</p>
        {order.readBy === 'claude' && <p className="meta">บางช่องอ่านโดย Claude</p>}
      </div>
      <form action={saveOrder}>
        <input type="hidden" name="id" value={order.id} />
        <input type="hidden" name="version" value={order.version} />
        <p className={missing.length > 0 ? 'problem' : 'meta'}>
          {missing.length > 0 ? `ยังขาด: ${missing.join(', ')}` : 'ข้อมูลครบ ตรวจเทียบกับข้อความก่อนยืนยัน'}
        </p>
        <div className="pair">
          <div>
            <label htmlFor={field('name')}>ชื่อผู้รับ</label>
            <input id={field('name')} name="name" defaultValue={order.name} />
          </div>
          <div>
            <label htmlFor={field('phone')}>เบอร์โทร</label>
            <input id={field('phone')} name="phone" type="tel" defaultValue={formatPhone(order.phone)} />
          </div>
        </div>
        <label htmlFor={field('address')}>ที่อยู่</label>
        <textarea id={field('address')} name="address" rows={2} defaultValue={order.address} />
        <fieldset>
          <legend>สินค้า</legend>
          {rows.map((item, index) => (
            <div className="item" key={index}>
              <input name="itemName" aria-label={`สินค้า ${index + 1}`} placeholder="ชื่อสินค้า" defaultValue={item.name} />
              <input
                name="itemQuantity"
                aria-label={`จำนวน ${index + 1}`}
                placeholder="จำนวน"
                type="number"
                min="0"
                step="any"
                defaultValue={item.quantity || ''}
              />
              <input name="itemUnit" aria-label={`หน่วย ${index + 1}`} placeholder="หน่วย" defaultValue={item.unit} />
            </div>
          ))}
        </fieldset>
        <label htmlFor={field('payment')}>วิธีจ่าย</label>
        <select id={field('payment')} name="payment" defaultValue={order.payment}>
          {(['', 'transfer', 'cod'] as const).map((value) => (
            <option key={value} value={value}>
              {PAYMENT_LABELS[value]}
            </option>
          ))}
        </select>
        <div className="buttons">
          <button className="primary" name="intent" value="confirm">
            ยืนยันออเดอร์
          </button>
          <button name="intent" value="save">
            บันทึกไว้ก่อน
          </button>
          <button className="quiet" name="intent" value="cancel">
            ยกเลิกร่างนี้
          </button>
        </div>
      </form>
    </article>
  )
}

function Waiting({ event }: { event: EventRow }) {
  return (
    <li>
      <div>
        <p className="message">{event.text || '(ไม่มีข้อความตัวอักษร)'}</p>
        <p className="meta">
          {platformLabel(event.platform)} · {event.senderName || 'ไม่ทราบชื่อ'} · {formatTime(event.receivedAt)} · {event.detail}
        </p>
      </div>
      <form action={markAnswered}>
        <input type="hidden" name="eventId" value={event.eventId} />
        <button>ตอบแล้ว</button>
      </form>
    </li>
  )
}

function Confirmed({ order }: { order: Order }) {
  return (
    <li>
      <div>
        <p>
          <strong>
            {order.id}. {order.name}
          </strong>{' '}
          {formatPhone(order.phone)}
        </p>
        <p>{order.items.map(formatItem).join(', ')}</p>
        <p className="meta">
          {order.address} · {PAYMENT_LABELS[order.payment]} · ยืนยัน {formatTime(order.confirmedAt!)}
        </p>
      </div>
      <form action={editAgain}>
        <input type="hidden" name="id" value={order.id} />
        <button>แก้อีกครั้ง</button>
      </form>
    </li>
  )
}
