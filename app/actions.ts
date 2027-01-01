'use server'

import { redirect } from 'next/navigation'
import { endSession, requireLogin, startSession } from '../lib/auth.ts'
import { adminPassword } from '../lib/config.ts'
import { closeEvent, database, reopenOrder, updateDraft } from '../lib/db.ts'
import { missingFields, normalizePhone, type OrderFields, type Payment } from '../lib/order.ts'
import { checkPassword } from '../lib/session.ts'

function text(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function readFields(form: FormData): OrderFields {
  const names = form.getAll('itemName').map(String)
  const quantities = form.getAll('itemQuantity').map(Number)
  const units = form.getAll('itemUnit').map(String)
  const phone = text(form, 'phone')
  const payment = text(form, 'payment')
  return {
    name: text(form, 'name'),
    phone: normalizePhone(phone) || phone,
    address: text(form, 'address').replace(/\s+/g, ' '),
    items: names
      .map((name, index) => ({
        name: name.trim(),
        quantity: quantities[index] || 0,
        unit: (units[index] ?? '').trim(),
      }))
      .filter((item) => item.name || item.quantity > 0),
    payment: (payment === 'transfer' || payment === 'cod' ? payment : '') satisfies Payment,
  }
}

export async function logIn(form: FormData): Promise<void> {
  const result = checkPassword(adminPassword(), text(form, 'password'))
  if (result !== 'ok') redirect(`/login?error=${result}`)
  await startSession()
  redirect('/')
}

export async function logOut(): Promise<void> {
  await endSession()
  redirect('/login')
}

export async function saveOrder(form: FormData): Promise<void> {
  await requireLogin()
  const id = Number(form.get('id'))
  const version = Number(form.get('version'))
  const intent = form.get('intent')
  const fields = readFields(form)

  const complete = missingFields(fields).length === 0
  const status = intent === 'cancel' ? 'cancelled' : intent === 'confirm' && complete ? 'confirmed' : 'draft'
  const saved = updateDraft(database(), id, version, { ...fields, status })

  const notice = !saved
    ? 'stale'
    : status === 'cancelled'
      ? 'cancelled'
      : status === 'confirmed'
        ? 'confirmed'
        : intent === 'confirm'
          ? 'incomplete'
          : 'saved'
  redirect(`/?notice=${notice}&order=${id}`)
}

export async function editAgain(form: FormData): Promise<void> {
  await requireLogin()
  const id = Number(form.get('id'))
  reopenOrder(database(), id)
  redirect(`/?notice=reopened&order=${id}`)
}

export async function markAnswered(form: FormData): Promise<void> {
  await requireLogin()
  closeEvent(database(), text(form, 'eventId'))
  redirect('/?tab=waiting')
}
