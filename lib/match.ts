import { normalize } from './text.ts'

/**
 * เทียบคำที่ร้านตั้งไว้กับข้อความลูกค้า ยอมให้พิมพ์ผิดได้เล็กน้อย
 * ตรงตัวมาก่อนเสมอ คำใกล้เคียงใช้เมื่อไม่มีคำไหนตรงตัวเลย
 */
export type Match = { keyword: string; typed: string; exact: boolean; cost: number }

// วรรณยุกต์ ไม้ไต่คู้ และการันต์ เป็นจุดที่พิมพ์ตกบ่อยที่สุด
const MARK = /[\u0E47-\u0E4E]/
const SAME_SOUND = ['ิี', 'ึื', 'ุู', 'ใไ', 'สศษซ', 'นณ', 'ทธฑ', 'ตฏ', 'ดฎ', 'พภผ', 'คขฆ', 'ลร', 'ชฉ', 'ยญ', 'ถฐ']
const NEAR = new Map<string, string>()
for (const group of SAME_SOUND) for (const letter of group) NEAR.set(letter, group)

// คำต่างความหมายที่เขียนเกือบเหมือนกัน ห้ามนับว่าเป็นการพิมพ์ผิด
const DIFFERENT_WORDS = [['ส่ง', 'สั่ง'], ['ไกล', 'ใกล้'], ['ข้าว', 'ขาว'], ['เก่า', 'เก้า'], ['เสื้อ', 'เสือ'], ['ซื้อ', 'ซื่อ']] as const

const MAX_FUZZY_LENGTH = 200

/** ตัดช่องว่าง ตัวซ้ำ และคำที่คนพิมพ์ได้หลายแบบ ให้เหลือรูปเดียวกัน */
export function matchKey(text: string): string {
  return normalize(text)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(.)\1{2,}/gu, '$1')
    .replace(/งัย/g, 'ไง')
    .replace(/มั้ย|มั๊ย|มัย|ไม๊/g, 'ไหม')
    .replace(/เท่า?ไห?ร่?(?!่)/g, 'เท่าไหร่')
}

/** ยิ่งคำยาวยิ่งยอมให้ผิดได้มาก คำสั้นต้องตรงตัว เพราะผิดตัวเดียวก็เป็นคำอื่นแล้ว */
function budget(length: number): number {
  if (length < 4) return 0
  if (length < 6) return 0.5
  if (length < 9) return 1
  return length < 13 ? 1.5 : 2
}

function swapCost(a: string, b: string): number {
  if (a === b) return 0
  if (MARK.test(a) && MARK.test(b)) return 0.25
  const group = NEAR.get(a)
  if (group?.includes(b)) return /[ิีึืุูใไ]/.test(a) ? 0.25 : 0.5
  return 1
}

const dropCost = (letter: string) => (MARK.test(letter) ? 0.25 : 1)

/** ค่าความต่างที่น้อยที่สุดระหว่าง keyword กับส่วนต้นของ text */
function prefixDistance(keyword: string, text: string): { cost: number; length: number } {
  let row = [0]
  for (const [j, letter] of [...text].entries()) row.push(row[j]! + dropCost(letter))
  for (const [i, wanted] of [...keyword].entries()) {
    const next = [row[0]! + dropCost(wanted)]
    for (let j = 1; j <= text.length; j += 1) {
      const swap = swapCost(wanted, text[j - 1]!)
      next.push(
        Math.min(
          // คนแทบไม่พิมพ์ตัวแรกผิด ถ้าตัวแรกต่างกันมักเป็นคนละคำ เช่น "มีอะไร" กับ "สีอะไร"
          row[j - 1]! + (i === 0 && swap === 1 ? 2 : swap),
          row[j]! + dropCost(wanted),
          next[j - 1]! + dropCost(text[j - 1]!),
        ),
      )
    }
    row = next
  }
  const cost = Math.min(...row)
  return { cost, length: row.lastIndexOf(cost) }
}

function meansSomethingElse(keyword: string, typed: string): boolean {
  return DIFFERENT_WORDS.some(
    ([a, b]) => (keyword.includes(a) && typed.includes(b)) || (keyword.includes(b) && typed.includes(a)),
  )
}

const words = new Intl.Segmenter('th', { granularity: 'word' })

/** หาคำที่ใกล้ที่สุดเพียงคำเดียวในรายการ คืน null เมื่อไม่มีคำไหนใกล้พอ */
export function findKeyword(text: string, keywords: readonly string[]): Match | null {
  const message = matchKey(text)
  if (!message) return null

  const exact = keywords.find((keyword) => {
    const key = matchKey(keyword)
    return key.length >= 2 && message.includes(key)
  })
  if (exact) return { keyword: exact, typed: matchKey(exact), exact: true, cost: 0 }
  if (message.length > MAX_FUZZY_LENGTH) return null

  // คำใกล้เคียงต้องเริ่มที่ต้นคำ "ราคาส่ง" จึงไม่ถูกนับเป็น "ค่าส่ง"
  const starts = [...words.segment(message)].map((part) => part.index)
  let best: Match | null = null
  for (const keyword of keywords) {
    const key = matchKey(keyword)
    const allowed = budget(key.length)
    if (allowed === 0) continue
    for (const start of starts) {
      const { cost, length } = prefixDistance(key, message.slice(start, start + key.length + 2))
      if (cost > allowed || (best && cost >= best.cost)) continue
      const typed = message.slice(start, start + length)
      if (meansSomethingElse(key, message.slice(start, start + length + 1))) continue
      best = { keyword, typed, exact: false, cost }
    }
  }
  return best
}

/** ตรงกันทั้งข้อความ ใช้กับคำสั่งลัดของแอดมิน ตัวพิมพ์เล็กใหญ่และช่องว่างไม่มีผล */
export function isSameText(a: string, b: string): boolean {
  return matchKey(a) === matchKey(b) && matchKey(a) !== ''
}
