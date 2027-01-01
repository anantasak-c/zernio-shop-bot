import { database } from '../../../lib/db.ts'
import { formatTime } from '../../../lib/format.ts'
import { getDraft, listPublished } from '../../../lib/shop.ts'
import { restore } from '../../shop-actions.ts'
import { SettingsForm } from './form.tsx'

type SearchParams = Promise<{ saved?: string; restored?: string }>

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams
  const db = database()
  const { shopName, logo, catalogWords, catalogClosing, priceClosing } = getDraft(db)
  const versions = listPublished(db)
  return (
    <div className="settings">
      <header><h1>ตั้งค่า</h1></header>
      {query.restored === '1' && <p className="banner" role="status">ดึงฉบับเก่ากลับมาแล้ว ตรวจให้เรียบร้อยแล้วกด "นำไปใช้กับบอท"</p>}
      <SettingsForm
        key={JSON.stringify([shopName, logo, catalogWords, catalogClosing, priceClosing])}
        start={{ shopName, logo, catalogWords, catalogClosing, priceClosing }}
        saved={query.saved === '1'}
      />
      <section>
        <h2>ฉบับที่เคยใช้</h2>
        {versions.length === 0 && <p className="empty">ทุกครั้งที่กด "นำไปใช้กับบอท" จะเก็บไว้ที่นี่ ย้อนกลับได้</p>}
        <ul className="rows">
          {versions.map(({ version, publishedAt, content }, index) => (
            <li key={version}>
              <div>
                <p><strong>{formatTime(publishedAt)}</strong>{index === 0 && ' · บอทใช้อยู่'}</p>
                <p className="meta">สินค้า {content.products.length} · คำตอบ {content.answers.length} · คำสั่งลัด {content.shortcuts.length}</p>
              </div>
              {index > 0 && (
                <form action={restore}>
                  <input type="hidden" name="version" value={version} />
                  <button>ดึงกลับมาแก้</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
