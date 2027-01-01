import { headers } from 'next/headers'
import { getConnection, isPretending } from '../../../lib/connection.ts'
import { database } from '../../../lib/db.ts'
import { formatTime, platformLabel } from '../../../lib/format.ts'
import { HowTo } from '../../ui/howto.tsx'
import { Icon } from '../../ui/icons.tsx'
import { Disconnect, KeyForm, LiveForm, PageForm, TestAgain, Watch } from './forms.tsx'

/** ที่อยู่ที่เปิดหน้านี้อยู่ ใช้เติมช่องให้ คืนค่าว่างเมื่อยังอยู่ในเครื่อง */
async function currentAddress(): Promise<string> {
  const list = await headers()
  const host = list.get('x-forwarded-host') ?? list.get('host') ?? ''
  const protocol = list.get('x-forwarded-proto')?.split(',')[0] ?? 'http'
  return protocol === 'https' || isPretending() ? `${protocol}://${host}` : ''
}

export default async function ConnectPage() {
  const connection = getConnection(database())
  const { apiKey, keyFromEnv, page, pages, publicUrl, live, lastTestAt, lastMessageAt } = connection
  const address = publicUrl || (await currentAddress())
  const lights: [on: boolean, title: string, detail: string][] = [
    [apiKey !== '', 'API key ใช้ได้', apiKey ? 'ตรวจกับ Zernio แล้ว' : ''],
    [lastTestAt > 0, 'Zernio เรียกแอปถึง', lastTestAt > 0 ? `ทดสอบล่าสุด ${formatTime(lastTestAt)}` : 'กำลังรอข้อความทดสอบจาก Zernio'],
    [
      lastMessageAt > 0,
      'ได้รับข้อความลูกค้าแล้ว',
      lastMessageAt > 0 ? `ล่าสุด ${formatTime(lastMessageAt)}` : 'ใช้บัญชี Facebook อีกบัญชีทักเพจ 1 ข้อความ ไฟดวงนี้จะติดเอง',
    ],
  ]

  return (
    <div className="connect">
      <header><h1>เชื่อมเพจ</h1></header>
      <ol className="stages">
        <li className={apiKey ? 'done' : 'now'}>
          <h2>วาง API key ของ Zernio</h2>
          {apiKey ? (
            <>
              <p>ใช้ key ที่ลงท้ายด้วย <code>{apiKey.slice(-4)}</code> {keyFromEnv && 'จากไฟล์ .env'}</p>
              {!keyFromEnv && (
                <details className="change" key={apiKey.slice(-4)}><summary>เปลี่ยน key</summary><KeyForm /></details>
              )}
            </>
          ) : (
            <>
              <KeyForm />
              <HowTo id="key" label="ยังไม่มี key ทำยังไง" />
            </>
          )}
        </li>

        <li className={page ? 'done' : apiKey ? 'now' : 'later'}>
          <h2>เลือกเพจ</h2>
          {!apiKey && <p className="hint">วาง key ก่อน แล้วรายชื่อเพจจะขึ้นตรงนี้</p>}
          {apiKey && !page && !address && (
            <div className="notice">
              <Icon name="alert" />
              <div>
                <p><strong>แอปยังเปิดอยู่ในเครื่องของคุณ</strong> Zernio จึงส่งข้อความเข้ามาไม่ได้ เอาแอปขึ้นเว็บก่อน แล้วเปิดหน้านี้จากที่อยู่ใหม่</p>
                <HowTo id="host" label="เอาขึ้นเว็บยังไง" />
              </div>
            </div>
          )}
          {page && <p>เชื่อมกับ <strong>{page.name}</strong> ({platformLabel(page.platform)}) อยู่</p>}
          {apiKey && page && (
            <details className="change">
              <summary>เปลี่ยนเพจหรือที่อยู่เว็บ</summary>
              <PageForm pages={pages} current={page.id} address={address} />
            </details>
          )}
          {apiKey && !page && <PageForm pages={pages} current="" address={address} />}
        </li>

        <li className={!page ? 'later' : lastTestAt && lastMessageAt ? 'done' : 'now'}>
          <h2>ตรวจว่าต่อกันแล้ว</h2>
          {page ? (
            <>
              <ul className="lights">
                {lights.map(([on, title, detail]) => (
                  <li key={title} className={on ? 'on' : undefined}>
                    <i aria-hidden="true" />
                    <span><strong>{title}</strong><small>{detail}</small></span>
                    <span className="visually-hidden">{on ? 'ผ่าน' : 'ยังไม่ผ่าน'}</span>
                  </li>
                ))}
              </ul>
              <TestAgain />
              <Watch waiting={!lastTestAt || !lastMessageAt} />
              <HowTo id="test" label="ทดสอบยังไง" />
            </>
          ) : (
            <p className="hint">เชื่อมเพจแล้ว ไฟสถานะจะขึ้นตรงนี้</p>
          )}
        </li>

        <li id="live" className={live ? 'done' : page ? 'now' : 'later'}>
          <h2>ให้บอทตอบจริง</h2>
          <LiveForm live={live} ready={page !== null || keyFromEnv} />
        </li>
      </ol>
      {(page || (apiKey && !keyFromEnv)) && <Disconnect pageName={page?.name ?? ''} />}
    </div>
  )
}
