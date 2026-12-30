import { redirect } from 'next/navigation'
import { isLoggedIn } from '../../lib/auth.ts'
import { logIn } from '../actions.ts'

export const dynamic = 'force-dynamic'

const ERRORS: Record<string, string> = {
  wrong: 'รหัสผ่านไม่ถูกต้อง',
  locked: 'ใส่รหัสผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่',
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await isLoggedIn()) redirect('/')
  const error = ERRORS[(await searchParams).error ?? '']
  return (
    <main className="login">
      <h1>ตรวจออเดอร์จากแชต</h1>
      <form action={logIn}>
        <label htmlFor="password">รหัสผ่าน</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <button className="primary">เข้าสู่ระบบ</button>
      </form>
    </main>
  )
}
