import type { ReactNode } from 'react'
import { requireLogin } from '../../lib/auth.ts'
import { getConnection } from '../../lib/connection.ts'
import { database } from '../../lib/db.ts'
import { getDraft, getPublished, hasUnpublishedChanges } from '../../lib/shop.ts'
import { Navigation } from '../ui/navigation.tsx'
import { PublishBar } from '../ui/publish-bar.tsx'

// มีข้อมูลลูกค้า ห้ามสร้างหน้าเก็บไว้ล่วงหน้า
export const dynamic = 'force-dynamic'

export default async function ShopLayout({ children }: { children: ReactNode }) {
  await requireLogin()
  const db = database()
  const draft = getDraft(db)
  const { page, live } = getConnection(db)
  return (
    <div className="shell">
      <a className="skip" href="#content">ข้ามไปเนื้อหา</a>
      <Navigation shopName={draft.shopName} logo={draft.logo} status={page ? (live ? 'live' : 'waiting') : 'none'} />
      <div className="page">
        <PublishBar state={hasUnpublishedChanges(db) ? (getPublished(db) ? 'changed' : 'never') : 'current'} />
        <main id="content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  )
}
