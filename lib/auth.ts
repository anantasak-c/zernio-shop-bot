import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { adminPassword } from './config.ts'
import { createSession, isValidSession, SESSION_SECONDS } from './session.ts'

const COOKIE = 'shop_session'

export async function isLoggedIn(): Promise<boolean> {
  return isValidSession(adminPassword(), (await cookies()).get(COOKIE)?.value)
}

/** เรียกก่อนอ่านหรือแก้ข้อมูลลูกค้าทุกครั้ง */
export async function requireLogin(): Promise<void> {
  if (!(await isLoggedIn())) redirect('/login')
}

export async function startSession(): Promise<void> {
  const isHttps = (await headers()).get('x-forwarded-proto') === 'https'
  ;(await cookies()).set(COOKIE, createSession(adminPassword()), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_SECONDS,
  })
}

export async function endSession(): Promise<void> {
  ;(await cookies()).delete(COOKIE)
}
