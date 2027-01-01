'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { tryMessage, type Trial } from '../../shop-actions.ts'
import { Chat } from '../../ui/chat.tsx'
import { Icon } from '../../ui/icons.tsx'

const EXAMPLES = ['ค่าสงเท่าไหร่', 'รายการสินค้า', 'ของอยู่ไหนแล้วคะ']
type Turn = { text: string; result: Trial | null }

const SILENT = { order: 'บอทร่างออเดอร์ให้ ไม่ตอบลูกค้า', person: 'บอทเงียบ รอคนตอบ', reply: '' }

export function TryBox() {
  const [turns, setTurns] = useState<Turn[]>([])
  const [typing, setTyping] = useState('')
  const [problem, setProblem] = useState('')
  const [pending, startTransition] = useTransition()
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const box = end.current?.parentElement
    if (box) box.scrollTop = box.scrollHeight
  }, [turns])

  function ask(text: string) {
    if (!text.trim() || pending) return
    setProblem('')
    setTyping('')
    setTurns((current) => [...current.slice(-5), { text, result: null }])
    startTransition(async () => {
      try {
        const result = await tryMessage(text)
        setTurns((current) => current.map((turn, index) => (index === current.length - 1 ? { ...turn, result } : turn)))
      } catch {
        setTurns((current) => current.slice(0, -1))
        setTyping(text)
        setProblem('ลองไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วส่งใหม่')
      }
    })
  }
  return (
    <aside className="preview try" aria-label="ลองถามบอท">
      <h2>ลองถามบอท</h2>
      <div className="conversation" aria-live="polite">
        {turns.length === 0 && <p className="chat-empty">พิมพ์แบบที่ลูกค้าพิมพ์จริง แล้วดูว่าบอทจะตอบอะไร เพราะอะไร</p>}
        {turns.map((turn, index) => (
          <div className="turn" key={index}>
            <Chat lines={[{ from: 'customer', message: turn.text }, ...(turn.result?.messages ?? []).map((message) => ({ from: 'bot' as const, message }))]} />
            {turn.result && (
              <p className={`why ${turn.result.action}`}>
                {SILENT[turn.result.action] && <strong>{SILENT[turn.result.action]}</strong>}
                {turn.result.why}
                {turn.result.unknown && <Link href={`/answers?new=1&word=${encodeURIComponent(turn.text)}`}>เพิ่มคำตอบเรื่องนี้</Link>}
              </p>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      {turns.length === 0 && (
        <div className="examples">
          {EXAMPLES.map((text) => <button type="button" key={text} onClick={() => ask(text)}>{text}</button>)}
        </div>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      <form
        className="composer"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          ask(typing)
        }}
      >
        <input aria-label="ข้อความของลูกค้า" placeholder="พิมพ์ข้อความลูกค้า" value={typing} maxLength={1000} onChange={(event) => setTyping(event.target.value)} />
        <button className="primary icon-only" aria-label="ส่ง" disabled={pending}><Icon name="send" /></button>
      </form>
    </aside>
  )
}
