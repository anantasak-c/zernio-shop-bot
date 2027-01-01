'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useEffect, useState } from 'react'
import { initial } from '../../../lib/format.ts'
import type { Page } from '../../../lib/zernio.ts'
import { refreshPages, removeConnection, submitKey, submitPage, testAgain, turnOff, turnOn } from '../../connect-actions.ts'
import { SubmitButton } from '../../ui/fields.tsx'
import { Icon } from '../../ui/icons.tsx'

function Problem({ text }: { text: string | undefined }) {
  return text ? <p className="problem" role="alert">{text}</p> : null
}

export function KeyForm() {
  const [state, action] = useActionState(submitKey, null)
  return (
    <form action={action}>
      <div className="inline">
        <input name="apiKey" type="password" aria-label="API key" placeholder="ขึ้นต้นด้วย sk_" autoComplete="off" spellCheck={false} required />
        <SubmitButton busy="กำลังตรวจ…">ตรวจ key</SubmitButton>
      </div>
      <Problem text={state?.error} />
    </form>
  )
}

const KIND: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram' }

export function PageForm({ pages, current, address }: { pages: Page[]; current: string; address: string }) {
  const [state, action] = useActionState(submitPage, null)
  const [reload, reloadAction, loading] = useActionState(refreshPages, null)
  const usable = pages.filter((page) => page.ready)
  const [picked, setPicked] = useState(current || (usable.length === 1 ? usable[0]!.id : ''))
  return (
    <>
      <form action={action} className="page-form">
        {pages.length === 0 ? (
          <p className="notice"><Icon name="alert" /><span>บัญชี Zernio นี้ยังไม่มีเพจ เชื่อมเพจใน Zernio ก่อน แล้วกลับมากดโหลดรายชื่อใหม่</span></p>
        ) : (
          <fieldset className="pages">
            <legend className="visually-hidden">เพจ</legend>
            {pages.map((page) => (
              <label key={page.id} className={page.ready ? undefined : 'lost'}>
                <input type="radio" name="page" value={page.id} disabled={!page.ready} checked={picked === page.id} onChange={() => setPicked(page.id)} />
                {page.picture ? <img src={page.picture} alt="" referrerPolicy="no-referrer" /> : <span className="letter" aria-hidden="true">{initial(page.name)}</span>}
                <span><strong>{page.name}</strong><small>{page.ready ? (KIND[page.platform] ?? page.platform) : 'หลุดการเชื่อมต่อ เชื่อมใหม่ใน Zernio'}</small></span>
              </label>
            ))}
          </fieldset>
        )}
        {pages.length > 0 && (
          <>
            <div className="field">
              <label htmlFor="publicUrl">ที่อยู่เว็บของแอปนี้</label>
              <input id="publicUrl" name="publicUrl" type="url" defaultValue={address} placeholder="https://" required />
            </div>
            <Problem text={state?.error} />
            <SubmitButton busy="กำลังเชื่อม…">{current ? 'เชื่อมใหม่' : 'เชื่อมเพจนี้'}</SubmitButton>
          </>
        )}
      </form>
      <form action={reloadAction} className="reload">
        <a className="button" href="https://zernio.com/dashboard" target="_blank" rel="noreferrer">เปิด Zernio<Icon name="external" size={16} /></a>
        <button disabled={loading}>{loading ? 'กำลังโหลด…' : 'โหลดรายชื่อใหม่'}</button>
      </form>
      <Problem text={reload?.error} />
    </>
  )
}

export function TestAgain() {
  const [state, action, pending] = useActionState(testAgain, null)
  return (
    <form action={action}>
      <button disabled={pending}>{pending ? 'กำลังส่ง…' : 'ทดสอบอีกครั้ง'}</button>
      <Problem text={state?.error} />
    </form>
  )
}

const CHECK_EVERY_MS = 3000
const STOP_AFTER_MS = 5 * 60 * 1000

/** ดึงสถานะใหม่เองระหว่างรอ จะได้ไม่ต้องกดรีเฟรช */
export function Watch({ waiting }: { waiting: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (!waiting) return
    const startedAt = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - startedAt > STOP_AFTER_MS) clearInterval(timer)
      else if (document.visibilityState === 'visible') router.refresh()
    }, CHECK_EVERY_MS)
    return () => clearInterval(timer)
  }, [waiting, router])
  return null
}

export function LiveForm({ live, ready }: { live: boolean; ready: boolean }) {
  const [state, action] = useActionState(turnOn, null)
  const [off, offAction, pending] = useActionState(turnOff, null)
  if (live) {
    return (
      <form action={offAction}>
        <p><strong>บอทตอบลูกค้าอยู่</strong></p>
        <button disabled={pending}>หยุดตอบ</button>
        <Problem text={off?.error} />
      </form>
    )
  }
  return (
    <form action={action}>
      <p>ตอนนี้บอทคิดคำตอบให้ดูในหน้าออเดอร์ แท็บ "บอทตอบ" แต่ยังไม่ส่งหาลูกค้า</p>
      <label className="tick">
        <input type="checkbox" name="alone" disabled={!ready} />
        <span>เพจนี้ไม่มีบอทอื่นตอบอยู่</span>
      </label>
      <Problem text={state?.error} />
      {ready ? <SubmitButton className="go" busy="กำลังเปิด…">เปิดให้บอทตอบ</SubmitButton> : <button disabled>เปิดให้บอทตอบ</button>}
    </form>
  )
}

export function Disconnect({ pageName }: { pageName: string }) {
  const [state, action] = useActionState(removeConnection, null)
  const question = pageName ? `เลิกเชื่อม "${pageName}" เลยไหม บอทจะหยุดตอบ และต้องวาง key ใหม่ถ้าจะใช้อีก` : 'ลบ API key ออกเลยไหม'
  return (
    <form action={action} className="disconnect" onSubmit={(event) => !window.confirm(question) && event.preventDefault()}>
      <SubmitButton className="quiet" busy="กำลังเลิกเชื่อม…">{pageName ? 'เลิกเชื่อมเพจ' : 'ลบ key'}</SubmitButton>
      <Problem text={state?.error} />
    </form>
  )
}
