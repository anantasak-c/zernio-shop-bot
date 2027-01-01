'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { OutMessage } from '../lib/catalog.ts'
import { requireLogin } from '../lib/auth.ts'
import { database } from '../lib/db.ts'
import { decide } from '../lib/decide.ts'
import { saveMedia } from '../lib/media.ts'
import { loadSample } from '../lib/sample.ts'
import {
  changeDraft, ContentError, getDraft, newId, publish, restoreVersion,
  type Answer, type Product, type Shortcut, type ShopContent,
} from '../lib/shop.ts'

/** ข้อความผิดพลาดที่แสดงในฟอร์ม ค่าที่พิมพ์ไว้ไม่หาย */
export type FormState = { error: string }

const text = (form: FormData, name: string) => String(form.get(name) ?? '').replace(/\r\n/g, '\n').trim()
const list = (form: FormData, name: string) => form.getAll(name).map((value) => String(value).trim()).filter(Boolean)

/** คืนข้อความเมื่อข้อมูลไม่ผ่าน และรีเฟรชทุกหน้าเมื่อบันทึกแล้ว */
async function change(edit: (draft: ShopContent) => ShopContent): Promise<FormState | null> {
  await requireLogin()
  try {
    changeDraft(database(), edit)
  } catch (error) {
    if (error instanceof ContentError) return { error: error.message }
    throw error
  }
  revalidatePath('/', 'layout')
  return null
}

function put<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((other) => other.id === item.id) ? items.map((other) => (other.id === item.id ? item : other)) : [...items, item]
}

// ---------- สินค้า ----------

export async function saveProduct(_: FormState | null, form: FormData): Promise<FormState | null> {
  const prices = form.getAll('sizePrice').map((value) => Number(String(value).replace(/[,\s]/g, '')))
  const sizes = form.getAll('sizeLabel').map((label, index) => ({ label: String(label).trim(), price: prices[index] ?? 0 }))
  const product: Product = {
    id: text(form, 'id') || newId(),
    name: text(form, 'name').replace(/\s+/g, ' '),
    group: text(form, 'group'),
    note: text(form, 'note'),
    image: text(form, 'image'),
    sizes,
    onSale: form.get('onSale') === 'on',
  }
  const failed = await change((draft) => ({ ...draft, products: put(draft.products, product) }))
  if (failed) return failed
  redirect(`/products?id=${product.id}&saved=1`)
}

export async function removeProduct(form: FormData): Promise<void> {
  await change((draft) => ({ ...draft, products: draft.products.filter((product) => product.id !== text(form, 'id')) }))
  redirect('/products')
}

/** สลับกับสินค้าตัวก่อนหน้าหรือถัดไปในหมวดเดียวกัน */
export async function moveProduct(form: FormData): Promise<void> {
  const id = text(form, 'id')
  const step = form.get('step') === 'up' ? -1 : 1
  await change((draft) => {
    const from = draft.products.findIndex((product) => product.id === id)
    let to = from + step
    while (draft.products[to] && draft.products[to]!.group !== draft.products[from]?.group) to += step
    if (from < 0 || !draft.products[to]) return draft
    const products = [...draft.products]
    ;[products[from], products[to]] = [products[to]!, products[from]!]
    return { ...draft, products }
  })
  redirect(`/products?id=${id}`)
}

export async function useSampleShop(): Promise<void> {
  await requireLogin()
  const db = database()
  // ปุ่มนี้มีเฉพาะร้านที่ยังว่าง กันทับของจริงเมื่อเปิดหน้าค้างไว้
  if (getDraft(db).products.length === 0) loadSample(db)
  revalidatePath('/', 'layout')
  redirect('/products')
}

// ---------- คำตอบ ----------

export async function saveAnswer(_: FormState | null, form: FormData): Promise<FormState | null> {
  const answer: Answer = {
    id: text(form, 'id') || newId(),
    topic: text(form, 'topic'),
    keywords: list(form, 'keywords'),
    answer: text(form, 'answer'),
    image: text(form, 'image'),
    on: form.get('on') === 'on',
  }
  const failed = await change((draft) => ({ ...draft, answers: put(draft.answers, answer) }))
  if (failed) return failed
  redirect(`/answers?id=${answer.id}&saved=1`)
}

export async function removeAnswer(form: FormData): Promise<void> {
  await change((draft) => ({ ...draft, answers: draft.answers.filter((answer) => answer.id !== text(form, 'id')) }))
  redirect('/answers')
}

export async function savePersonWords(_: FormState | null, form: FormData): Promise<FormState | null> {
  const failed = await change((draft) => ({ ...draft, personWords: list(form, 'personWords') }))
  if (failed) return failed
  redirect('/answers?id=person&saved=1')
}

// ---------- คำสั่งลัด ----------

export async function saveShortcut(_: FormState | null, form: FormData): Promise<FormState | null> {
  const shortcut: Shortcut = {
    id: text(form, 'id') || newId(),
    words: list(form, 'words'),
    text: text(form, 'text'),
    image: text(form, 'image'),
  }
  const failed = await change((draft) => ({ ...draft, shortcuts: put(draft.shortcuts, shortcut) }))
  if (failed) return failed
  redirect(`/shortcuts?id=${shortcut.id}&saved=1`)
}

export async function removeShortcut(form: FormData): Promise<void> {
  await change((draft) => ({ ...draft, shortcuts: draft.shortcuts.filter((shortcut) => shortcut.id !== text(form, 'id')) }))
  redirect('/shortcuts')
}

// ---------- ตั้งค่าร้าน ----------

export async function saveSettings(_: FormState | null, form: FormData): Promise<FormState | null> {
  const failed = await change((draft) => ({
    ...draft,
    shopName: text(form, 'shopName'),
    logo: text(form, 'logo'),
    catalogWords: list(form, 'catalogWords'),
    catalogClosing: text(form, 'catalogClosing'),
    priceClosing: text(form, 'priceClosing'),
  }))
  if (failed) return failed
  redirect('/settings?saved=1')
}

// ---------- นำไปใช้ ----------

export async function publishNow(): Promise<void> {
  await requireLogin()
  publish(database())
  revalidatePath('/', 'layout')
}

export async function restore(form: FormData): Promise<void> {
  await requireLogin()
  restoreVersion(database(), Number(form.get('version')))
  revalidatePath('/', 'layout')
  redirect('/settings?restored=1')
}

// ---------- รูปและการลองพิมพ์ ----------

export async function uploadImage(form: FormData): Promise<{ image: string; error?: undefined } | { error: string }> {
  await requireLogin()
  const file = form.get('file')
  if (!(file instanceof Blob)) return { error: 'เลือกรูปก่อน' }
  try {
    return { image: saveMedia(Buffer.from(await file.arrayBuffer())) }
  } catch (error) {
    if (error instanceof ContentError) return { error: error.message }
    throw error
  }
}

export type Trial = { action: 'order' | 'reply' | 'person'; why: string; unknown: boolean; messages: OutMessage[] }

/** ใช้ฉบับร่าง เพื่อให้ลองก่อนนำไปใช้จริง */
export async function tryMessage(typed: string): Promise<Trial> {
  await requireLogin()
  const decision = decide(getDraft(database()), { text: typed.slice(0, 1000) })
  const unknown = decision.action === 'person' && decision.unknown === true
  return { action: decision.action, why: decision.why, unknown, messages: decision.action === 'reply' ? decision.messages : [] }
}
