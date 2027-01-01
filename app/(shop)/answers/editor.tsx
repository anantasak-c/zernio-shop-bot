'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { EMPTY_TEXTS } from '../../../lib/defaults.ts'
import type { Answer } from '../../../lib/shop.ts'
import { removeAnswer, saveAnswer, savePersonWords } from '../../shop-actions.ts'
import { ImageField, SubmitButton, useUnsaved, WordsField } from '../../ui/fields.tsx'
import { Icon } from '../../ui/icons.tsx'

function SavedNote({ show }: { show: boolean }) {
  return show ? <p className="saved" role="status"><Icon name="check" size={18} />บันทึกแล้ว ลองพิมพ์ถามดูได้เลย</p> : null
}

export function AnswerEditor({ answer, word, saved }: { answer: Answer | null; word: string; saved: boolean }) {
  const [state, action] = useActionState(saveAnswer, null)
  const start = {
    topic: answer?.topic ?? '',
    keywords: answer?.keywords ?? (word ? [word] : []),
    answer: answer?.answer ?? '',
    image: answer?.image ?? '',
    on: answer?.on ?? true,
  }
  const [value, setValue] = useState(start)
  const set = (change: Partial<typeof value>) => setValue((current) => ({ ...current, ...change }))
  const dirty = JSON.stringify(value) !== JSON.stringify(start)
  useUnsaved(dirty)
  return (
    <section className="editor">
      <Link className="back" href="/answers"><Icon name="back" size={18} />คำตอบทั้งหมด</Link>
      <header><h2>{answer ? value.topic || 'คำตอบ' : 'เพิ่มคำตอบ'}</h2></header>
      <form action={action}>
        <input type="hidden" name="id" value={answer?.id ?? ''} />
        <label className="switch">
          <input type="checkbox" role="switch" name="on" checked={value.on} onChange={(event) => set({ on: event.target.checked })} />
          <span>{value.on ? 'ใช้อยู่' : 'ปิดอยู่ บอทจะไม่ใช้คำตอบนี้'}</span>
        </label>
        <div className="field">
          <label htmlFor="topic">เรื่อง</label>
          <input id="topic" name="topic" value={value.topic} maxLength={60} required placeholder={EMPTY_TEXTS.topic} onChange={(event) => set({ topic: event.target.value })} />
        </div>
        <WordsField
          name="keywords"
          label="คำที่ลูกค้าใช้ถาม"
          hint='ใส่คำที่เจาะจง เช่น "ค่าส่ง" แทน "ส่ง" พิมพ์ผิดเล็กน้อยบอทเข้าใจเอง ไม่ต้องใส่ทุกแบบ'
          words={value.keywords}
          onChange={(keywords) => set({ keywords })}
        />
        <div className="field">
          <label htmlFor="answer">บอทตอบว่า</label>
          <textarea id="answer" name="answer" rows={4} required maxLength={1000} value={value.answer} placeholder={EMPTY_TEXTS.answer} onChange={(event) => set({ answer: event.target.value })} />
        </div>
        <ImageField name="image" label="รูปประกอบ (ไม่ใส่ก็ได้)" image={value.image} shape="whole" onChange={(image) => set({ image })} />
        <div className="save">
          {state?.error && <p className="problem" role="alert">{state.error}</p>}
          <SavedNote show={saved && !dirty && !state?.error} />
          <SubmitButton busy="กำลังบันทึก…">บันทึก</SubmitButton>
        </div>
      </form>
      {answer && (
        <form action={removeAnswer} onSubmit={(event) => !window.confirm(`ลบคำตอบ "${answer.topic}" เลยไหม`) && event.preventDefault()}>
          <input type="hidden" name="id" value={answer.id} />
          <button className="quiet"><Icon name="trash" size={18} />ลบคำตอบนี้</button>
        </form>
      )}
    </section>
  )
}

export function PersonWordsEditor({ words: start, saved }: { words: string[]; saved: boolean }) {
  const [state, action] = useActionState(savePersonWords, null)
  const [words, setWords] = useState(start)
  const dirty = words.join('\n') !== start.join('\n')
  useUnsaved(dirty)
  return (
    <section className="editor">
      <Link className="back" href="/answers"><Icon name="back" size={18} />คำตอบทั้งหมด</Link>
      <header><h2>เรื่องที่บอทไม่ตอบเอง</h2></header>
      <form action={action}>
        <WordsField
          name="personWords"
          label="เจอคำเหล่านี้ ให้เงียบไว้"
          hint="ใช้กับเรื่องของหาย ของเสียหาย หรือคืนเงิน บอทจะไม่ตอบแม้ข้อความมีคำที่ตรงกับคำตอบอื่น และขึ้นรายการให้คนตอบ"
          words={words}
          onChange={setWords}
        />
        <div className="save">
          {state?.error && <p className="problem" role="alert">{state.error}</p>}
          <SavedNote show={saved && !dirty && !state?.error} />
          <SubmitButton busy="กำลังบันทึก…">บันทึก</SubmitButton>
        </div>
      </form>
    </section>
  )
}
