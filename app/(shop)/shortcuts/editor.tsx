'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import type { Shortcut } from '../../../lib/shop.ts'
import { removeShortcut, saveShortcut } from '../../shop-actions.ts'
import { Chat, type ChatLine } from '../../ui/chat.tsx'
import { ImageField, SubmitButton, useUnsaved, WordsField } from '../../ui/fields.tsx'
import { Icon } from '../../ui/icons.tsx'

export function ShortcutEditor({ shortcut, saved }: { shortcut: Shortcut | null; saved: boolean }) {
  const [state, action] = useActionState(saveShortcut, null)
  const start = { words: shortcut?.words ?? [], text: shortcut?.text ?? '', image: shortcut?.image ?? '' }
  const [value, setValue] = useState(start)
  const set = (change: Partial<typeof value>) => setValue((current) => ({ ...current, ...change }))
  const dirty = JSON.stringify(value) !== JSON.stringify(start)
  useUnsaved(dirty)
  const lines: ChatLine[] = [
    { from: 'bot', message: value.words[0] ?? 'คำสั่งลัด' },
    ...(value.text.trim() ? [{ from: 'bot' as const, message: value.text }] : []),
    ...(value.image ? [{ from: 'bot' as const, message: { image: value.image } }] : []),
  ]
  return (
    <>
      <section className="editor">
        <Link className="back" href="/shortcuts"><Icon name="back" size={18} />คำสั่งลัดทั้งหมด</Link>
        <header><h2>{shortcut ? value.words[0] || 'คำสั่งลัด' : 'เพิ่มคำสั่งลัด'}</h2></header>
        <form action={action}>
          <input type="hidden" name="id" value={shortcut?.id ?? ''} />
          <WordsField
            name="words"
            label="แอดมินพิมพ์ว่า"
            hint="ต้องพิมพ์คำนี้คำเดียวทั้งข้อความ ตัวพิมพ์เล็กใหญ่ไม่มีผล"
            words={value.words}
            placeholder="เช่น Kbank แล้วกด Enter"
            onChange={(words) => set({ words })}
          />
          <div className="field">
            <label htmlFor="text">บอทส่งข้อความ</label>
            <textarea id="text" name="text" rows={3} maxLength={1000} value={value.text} onChange={(event) => set({ text: event.target.value })} />
          </div>
          <ImageField name="image" label="และส่งรูป" hint="เช่น QR รับเงิน แผนที่ร้าน ส่งทั้งรูปโดยไม่ตัดขอบ" image={value.image} shape="whole" onChange={(image) => set({ image })} />
          <div className="save">
            {state?.error && <p className="problem" role="alert">{state.error}</p>}
            {saved && !dirty && !state?.error && <p className="saved" role="status"><Icon name="check" size={18} />บันทึกแล้ว กด "นำไปใช้กับบอท" เมื่อพร้อม</p>}
            <SubmitButton busy="กำลังบันทึก…">บันทึก</SubmitButton>
          </div>
        </form>
        {shortcut && (
          <form action={removeShortcut} onSubmit={(event) => !window.confirm(`ลบคำสั่ง "${shortcut.words[0]}" เลยไหม`) && event.preventDefault()}>
            <input type="hidden" name="id" value={shortcut.id} />
            <button className="quiet"><Icon name="trash" size={18} />ลบคำสั่งนี้</button>
          </form>
        )}
      </section>
      <aside className="preview" aria-label="ตัวอย่างในแชท">
        <h2>ลูกค้าจะเห็นแบบนี้</h2>
        <Chat lines={lines} />
      </aside>
    </>
  )
}
