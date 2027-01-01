'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { initial } from '../../lib/format.ts'
import { logOut } from '../actions.ts'
import { Icon, type IconName } from './icons.tsx'

type Status = 'live' | 'waiting' | 'none'
const STATUS: Record<Status, string> = { live: 'ตอบจริงอยู่', waiting: 'ยังไม่เปิดตอบ', none: 'ยังไม่เชื่อม' }

const MAIN: [href: string, label: string, icon: IconName][] = [
  ['/', 'ออเดอร์', 'orders'],
  ['/products', 'สินค้า', 'products'],
  ['/answers', 'คำตอบบอท', 'answers'],
  ['/shortcuts', 'คำสั่งลัด', 'shortcuts'],
]
const MORE: typeof MAIN = [
  ['/connect', 'เชื่อมเพจ', 'connect'],
  ['/help', 'วิธีใช้', 'help'],
  ['/settings', 'ตั้งค่า', 'settings'],
]

export function Navigation({ shopName, logo, status }: { shopName: string; logo: string; status: Status }) {
  const path = usePathname()
  const more = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (more.current) more.current.open = false
  }, [path])

  const item = ([href, label, icon]: (typeof MAIN)[number]) => (
    <li key={href}>
      <Link href={href} aria-current={path === href ? 'page' : undefined}>
        <Icon name={icon} />
        <span>{label}</span>
        {href === '/connect' && <small className={`status ${status}`}>{STATUS[status]}</small>}
      </Link>
    </li>
  )
  const isMore = MORE.some(([href]) => href === path)
  return (
    <nav className="side" aria-label="เมนูหลัก">
      <p className="shop">
        {logo ? <img src={`/media/${logo}`} alt="" /> : <span className="letter" aria-hidden="true">{initial(shopName)}</span>}
        <strong>{shopName}</strong>
      </p>
      <ul className="main-links">{MAIN.map(item)}</ul>
      <ul className="wide-links">{MORE.map(item)}</ul>
      <details className="more" ref={more}>
        <summary className={isMore ? 'current' : undefined}>
          <Icon name="menu" />
          <span>เพิ่มเติม</span>
        </summary>
        <div>
          <ul>{MORE.map(item)}</ul>
          <form action={logOut}>
            <button className="quiet">ออกจากระบบ</button>
          </form>
        </div>
      </details>
      <footer>
        <form action={logOut}>
          <button className="plain">ออกจากระบบ</button>
        </form>
        <a href="https://ai.anantasak.com" target="_blank" rel="noreferrer">ทำโดย FOMOLOGY</a>
      </footer>
    </nav>
  )
}
