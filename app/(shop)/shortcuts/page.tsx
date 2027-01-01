import Link from 'next/link'
import { database } from '../../../lib/db.ts'
import { getDraft } from '../../../lib/shop.ts'
import { Icon } from '../../ui/icons.tsx'
import { ShortcutEditor } from './editor.tsx'

type SearchParams = Promise<{ id?: string; new?: string; saved?: string }>

export default async function ShortcutsPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams
  const { shortcuts, catalogWords } = getDraft(database())
  const selected = shortcuts.find((shortcut) => shortcut.id === query.id)
  const editing = selected !== undefined || query.new !== undefined
  return (
    <div className={editing ? 'split editing' : 'split'}>
      <section className="list" aria-label="รายการคำสั่งลัด">
        <header>
          <h1>คำสั่งลัด</h1>
          <Link className="button" href="/shortcuts?new=1"><Icon name="plus" size={18} />เพิ่มคำสั่ง</Link>
        </header>
        <p className="hint">แอดมินพิมพ์คำเดียวในแชทลูกค้า บอทส่งข้อความหรือรูปที่เตรียมไว้ให้ ลูกค้าพิมพ์คำเดียวกันจะไม่ได้ผล</p>
        <ul>
          <li>
            <Link className="row" href="/settings#catalog">
              <Icon name="products" />
              <span>
                <strong>{catalogWords[0]}</strong>
                <small>ส่งการ์ดสินค้าทั้งหมด มีให้อยู่แล้ว</small>
              </span>
            </Link>
          </li>
          {shortcuts.map((shortcut) => (
            <li key={shortcut.id}>
              <Link className="row" href={`/shortcuts?id=${shortcut.id}`} aria-current={shortcut.id === selected?.id ? 'true' : undefined}>
                {shortcut.image ? <img src={`/media/${shortcut.image}`} alt="" /> : <Icon name="shortcuts" />}
                <span>
                  <strong>{shortcut.words.join(' · ')}</strong>
                  <small>{shortcut.text || 'ส่งรูป'}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {editing ? (
        <ShortcutEditor key={selected?.id ?? 'new'} shortcut={selected ?? null} saved={query.saved === '1'} />
      ) : (
        <p className="pick">เลือกคำสั่งทางซ้ายเพื่อแก้ไข</p>
      )}
    </div>
  )
}
