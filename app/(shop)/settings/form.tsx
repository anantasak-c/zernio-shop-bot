'use client'

import { useActionState, useState } from 'react'
import type { ShopContent } from '../../../lib/shop.ts'
import { saveSettings } from '../../shop-actions.ts'
import { ImageField, SubmitButton, useUnsaved, WordsField } from '../../ui/fields.tsx'
import { Icon } from '../../ui/icons.tsx'

type Values = Pick<ShopContent, 'shopName' | 'logo' | 'catalogWords' | 'catalogClosing' | 'priceClosing'>

export function SettingsForm({ start, saved }: { start: Values; saved: boolean }) {
  const [state, action] = useActionState(saveSettings, null)
  const [value, setValue] = useState(start)
  const set = (change: Partial<Values>) => setValue((current) => ({ ...current, ...change }))
  const dirty = JSON.stringify(value) !== JSON.stringify(start)
  useUnsaved(dirty)
  return (
    <form action={action}>
      <section>
        <h2>ร้าน</h2>
        <div className="field">
          <label htmlFor="shopName">ชื่อร้าน</label>
          <input id="shopName" name="shopName" required maxLength={60} value={value.shopName} onChange={(event) => set({ shopName: event.target.value })} />
        </div>
        <ImageField name="logo" label="โลโก้" image={value.logo} shape="square" onChange={(logo) => set({ logo })} />
      </section>
      <section id="catalog">
        <h2>รายการสินค้าในแชท</h2>
        <WordsField
          name="catalogWords"
          label="คำที่เรียกดูสินค้า"
          hint="ใช้ได้ทั้งลูกค้าและแอดมิน"
          words={value.catalogWords}
          onChange={(catalogWords) => set({ catalogWords })}
        />
        <div className="field">
          <label htmlFor="catalogClosing">ข้อความหลังส่งการ์ดครบ</label>
          <input id="catalogClosing" name="catalogClosing" maxLength={500} value={value.catalogClosing} onChange={(event) => set({ catalogClosing: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="priceClosing">ข้อความหลังบอกราคา</label>
          <input id="priceClosing" name="priceClosing" maxLength={500} value={value.priceClosing} onChange={(event) => set({ priceClosing: event.target.value })} />
        </div>
      </section>
      <div className="save">
        {state?.error && <p className="problem" role="alert">{state.error}</p>}
        {saved && !dirty && !state?.error && <p className="saved" role="status"><Icon name="check" size={18} />บันทึกแล้ว กด "นำไปใช้กับบอท" เมื่อพร้อม</p>}
        <SubmitButton busy="กำลังบันทึก…">บันทึก</SubmitButton>
      </div>
    </form>
  )
}
