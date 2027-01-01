import { publishNow } from '../shop-actions.ts'
import { SubmitButton } from './fields.tsx'
import { Icon } from './icons.tsx'

const TEXT = {
  never: 'บอทยังไม่มีข้อมูลร้าน ตรวจสินค้ากับคำตอบ แล้วกดปุ่มนี้',
  changed: 'มีการแก้ที่บอทยังไม่ใช้',
  current: 'บอทใช้ข้อมูลล่าสุดแล้ว',
}

export function PublishBar({ state }: { state: keyof typeof TEXT }) {
  return (
    <div className={`publish ${state}`} role="status">
      <span>
        {state === 'current' && <Icon name="check" size={18} />}
        {TEXT[state]}
      </span>
      {state !== 'current' && (
        <form action={publishNow}>
          <SubmitButton className="go" busy="กำลังนำไปใช้…">นำไปใช้กับบอท</SubmitButton>
        </form>
      )}
    </div>
  )
}
