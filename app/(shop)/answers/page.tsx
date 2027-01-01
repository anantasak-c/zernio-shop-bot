import Link from 'next/link'
import { database } from '../../../lib/db.ts'
import { getDraft } from '../../../lib/shop.ts'
import { Icon } from '../../ui/icons.tsx'
import { AnswerEditor, PersonWordsEditor } from './editor.tsx'
import { TryBox } from './try-box.tsx'

type SearchParams = Promise<{ id?: string; new?: string; word?: string; saved?: string }>

export default async function AnswersPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams
  const { answers, personWords } = getDraft(database())
  const selected = answers.find((answer) => answer.id === query.id)
  const editing = selected !== undefined || query.id === 'person' || query.new !== undefined
  const saved = query.saved === '1'

  return (
    <div className={editing ? 'split editing' : 'split'}>
      <section className="list" aria-label="รายการคำตอบ">
        <header>
          <h1>คำตอบบอท</h1>
          <Link className="button" href="/answers?new=1"><Icon name="plus" size={18} />เพิ่มคำตอบ</Link>
        </header>
        <ul>
          {answers.map((answer) => (
            <li key={answer.id}>
              <Link className="row" href={`/answers?id=${answer.id}`} aria-current={answer.id === selected?.id ? 'true' : undefined}>
                <span>
                  <strong>{answer.topic}</strong>
                  <small>{answer.keywords.join(' · ')}</small>
                </span>
                {!answer.on && <em>ปิดอยู่</em>}
              </Link>
            </li>
          ))}
        </ul>
        {answers.length === 0 && <p className="empty">ยังไม่มีคำตอบ</p>}
        <div className="group">
          <h2>ให้คนตอบเท่านั้น</h2>
          <ul>
            <li>
              <Link className="row" href="/answers?id=person" aria-current={query.id === 'person' ? 'true' : undefined}>
                <Icon name="person" />
                <span>
                  <strong>เรื่องที่บอทไม่ตอบเอง</strong>
                  <small>{personWords.join(' · ')}</small>
                </span>
              </Link>
            </li>
          </ul>
        </div>
      </section>
      {query.id === 'person' ? (
        <PersonWordsEditor words={personWords} saved={saved} />
      ) : editing ? (
        <AnswerEditor key={selected?.id ?? 'new'} answer={selected ?? null} word={(query.word ?? '').slice(0, 60)} saved={saved} />
      ) : (
        <p className="pick">เลือกคำตอบทางซ้ายเพื่อแก้ไข</p>
      )}
      <TryBox />
    </div>
  )
}
