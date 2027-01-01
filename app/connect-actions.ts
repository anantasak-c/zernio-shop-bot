'use server'

import { revalidatePath } from 'next/cache'
import { requireLogin } from '../lib/auth.ts'
import { connectPage, ConnectionError, disconnect, reloadPages, saveKey, sendTest, setLive } from '../lib/connection.ts'
import { database } from '../lib/db.ts'
import { getPublished } from '../lib/shop.ts'
import { ZernioError } from '../lib/zernio.ts'
import type { FormState } from './shop-actions.ts'

/** ข้อผิดพลาดที่รู้สาเหตุแสดงในหน้า key ไม่เคยอยู่ในข้อความ */
async function attempt(work: () => void | Promise<unknown>): Promise<FormState | null> {
  await requireLogin()
  try {
    await work()
    return null
  } catch (error) {
    if (error instanceof ConnectionError || error instanceof ZernioError) return { error: error.message }
    throw error
  } finally {
    revalidatePath('/', 'layout')
  }
}

export const submitKey = async (_: FormState | null, form: FormData) =>
  attempt(() => saveKey(database(), String(form.get('apiKey') ?? '')))

export const refreshPages = async () => attempt(() => reloadPages(database()))

export const submitPage = async (_: FormState | null, form: FormData) =>
  attempt(() => connectPage(database(), String(form.get('page') ?? ''), String(form.get('publicUrl') ?? '')))

export const testAgain = async () => attempt(() => sendTest(database()))

export const turnOn = async (_: FormState | null, form: FormData) =>
  attempt(() => {
    if (form.get('alone') !== 'on') throw new ConnectionError('ติ๊กยืนยันก่อนว่าเพจนี้ไม่มีบอทอื่นตอบอยู่')
    if (!getPublished(database())) throw new ConnectionError('กด "นำไปใช้กับบอท" ก่อน บอทยังไม่มีข้อมูลร้าน')
    setLive(database(), true)
  })

export const turnOff = async () => attempt(() => setLive(database(), false))

export const removeConnection = async () => attempt(() => disconnect(database()))
