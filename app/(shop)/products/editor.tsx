'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { productMessages, toCard } from '../../../lib/catalog.ts'
import { EMPTY_TEXTS } from '../../../lib/defaults.ts'
import type { Product, Size } from '../../../lib/shop.ts'
import { moveProduct, removeProduct, saveProduct } from '../../shop-actions.ts'
import { Chat } from '../../ui/chat.tsx'
import { ImageField, SubmitButton, useUnsaved } from '../../ui/fields.tsx'
import { Icon } from '../../ui/icons.tsx'

type Row = { label: string; price: string }
const toRows = (sizes: Size[]): Row[] => sizes.map((size) => ({ label: size.label, price: String(size.price) }))

type Props = { product: Product | null; groups: string[]; priceClosing: string; saved: boolean }

export function ProductEditor({ product, groups, priceClosing, saved }: Props) {
  const [state, action] = useActionState(saveProduct, null)
  const start = {
    name: product?.name ?? '',
    group: product?.group ?? groups.at(-1) ?? '',
    note: product?.note ?? '',
    image: product?.image ?? '',
    onSale: product?.onSale ?? true,
    sizes: product ? toRows(product.sizes) : [{ label: '', price: '' }],
  }
  const [value, setValue] = useState(start)
  const set = (change: Partial<typeof value>) => setValue((current) => ({ ...current, ...change }))
  const setSize = (index: number, change: Partial<Row>) =>
    set({ sizes: value.sizes.map((size, i) => (i === index ? { ...size, ...change } : size)) })
  const dirty = JSON.stringify(value) !== JSON.stringify(start)
  useUnsaved(dirty)

  const preview: Product = {
    ...value,
    id: product?.id ?? 'new',
    sizes: value.sizes.map((size) => ({ label: size.label, price: Number(size.price.replace(/[,\s]/g, '')) || 0 })),
  }
  const card = toCard(preview)
  return (
    <>
      <section className="editor">
        <Link className="back" href="/products"><Icon name="back" size={18} />สินค้าทั้งหมด</Link>
        <header>
          <h2>{product ? value.name || 'สินค้า' : 'เพิ่มสินค้า'}</h2>
          {product && (
            <form action={moveProduct} className="move">
              <input type="hidden" name="id" value={product.id} />
              <button name="step" value="up" aria-label="เลื่อนขึ้น"><Icon name="up" /></button>
              <button name="step" value="down" aria-label="เลื่อนลง"><Icon name="down" /></button>
            </form>
          )}
        </header>
        <form action={action}>
          <input type="hidden" name="id" value={product?.id ?? ''} />
          <label className="switch">
            <input type="checkbox" role="switch" name="onSale" checked={value.onSale} onChange={(event) => set({ onSale: event.target.checked })} />
            <span>{value.onSale ? 'เปิดขาย' : 'ปิดขาย บอทจะไม่ส่งสินค้านี้'}</span>
          </label>
          <ImageField name="image" label="รูปสินค้า" image={value.image} shape="square" onChange={(image) => set({ image })} />
          <div className="pair">
            <div className="field">
              <label htmlFor="name">ชื่อสินค้า</label>
              <input id="name" name="name" value={value.name} maxLength={80} required onChange={(event) => set({ name: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="group">หมวด</label>
              <input id="group" name="group" value={value.group} maxLength={60} list="groups" placeholder={EMPTY_TEXTS.group} onChange={(event) => set({ group: event.target.value })} />
              <datalist id="groups">{groups.map((group) => <option key={group} value={group} />)}</datalist>
            </div>
          </div>
          <fieldset>
            <legend>ราคา</legend>
            {value.sizes.map((size, index) => (
              <div className="size" key={index}>
                <input name="sizeLabel" aria-label={`ขนาดที่ ${index + 1}`} placeholder={value.sizes.length > 1 ? 'ขนาด เช่น กล่องใหญ่' : 'ขนาด (ไม่ใส่ก็ได้)'} value={size.label} maxLength={40} onChange={(event) => setSize(index, { label: event.target.value })} />
                <span className="baht">
                  <input name="sizePrice" aria-label={`ราคาที่ ${index + 1} บาท`} inputMode="decimal" placeholder="0" required value={size.price} onChange={(event) => setSize(index, { price: event.target.value })} />
                  <span aria-hidden="true">บาท</span>
                </span>
                <button type="button" className="icon-only" disabled={value.sizes.length === 1} aria-label={`ลบราคาที่ ${index + 1}`} onClick={() => set({ sizes: value.sizes.filter((_, i) => i !== index) })}>
                  <Icon name="trash" size={18} />
                </button>
              </div>
            ))}
            <button type="button" className="add" onClick={() => set({ sizes: [...value.sizes, { label: '', price: '' }] })}>
              <Icon name="plus" size={16} />เพิ่มขนาด
            </button>
          </fieldset>
          <div className="field">
            <label htmlFor="note">รายละเอียดเพิ่มเติม</label>
            <textarea id="note" name="note" rows={2} value={value.note} maxLength={500} onChange={(event) => set({ note: event.target.value })} />
          </div>
          <div className="save">
            {state?.error && <p className="problem" role="alert">{state.error}</p>}
            {saved && !dirty && !state?.error && <p className="saved" role="status"><Icon name="check" size={18} />บันทึกแล้ว กด "นำไปใช้กับบอท" เมื่อพร้อม</p>}
            <SubmitButton busy="กำลังบันทึก…">บันทึก</SubmitButton>
          </div>
        </form>
        {product && (
          <form action={removeProduct} onSubmit={(event) => !window.confirm(`ลบ "${product.name}" เลยไหม`) && event.preventDefault()}>
            <input type="hidden" name="id" value={product.id} />
            <button className="quiet"><Icon name="trash" size={18} />ลบสินค้านี้</button>
          </form>
        )}
      </section>
      <aside className="preview" aria-label="ตัวอย่างในแชท">
        <h2>ลูกค้าจะเห็นแบบนี้</h2>
        <Chat
          lines={[
            { from: 'customer', message: 'รายการสินค้า' },
            { from: 'bot', message: { cards: [card], platform: 'facebook' } },
            { from: 'customer', message: card.button },
            ...productMessages({ priceClosing }, preview).map((message) => ({ from: 'bot' as const, message })),
          ]}
        />
      </aside>
    </>
  )
}
