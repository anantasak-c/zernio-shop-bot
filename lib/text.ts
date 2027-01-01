/** จัดข้อความแชทไทยให้อยู่รูปเดียวกันก่อนนำไปค้นหรือแยกข้อมูล */
export function normalize(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00A0\t]/g, ' ')
    // คีย์บอร์ดบางตัวพิมพ์สระอำแยกเป็นสองตัว เช่น "น" + "ํ" + "้" + "า"
    .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, '$1\u0E33')
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - 0x0e50))
}

/** ตัดช่องว่าง ตัวพิมพ์เล็กใหญ่ และตัวอักษรที่กดซ้ำออก ใช้เทียบคำค้นเท่านั้น */
export function searchKey(text: string): string {
  return normalize(text)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(.)\1{2,}/gu, '$1')
}

const QUESTION =
  /[?？]|ไหม|มั้ย|มั๊ย|ไม๊|หรือเปล่า|รึเปล่า|หรือยัง|รึยัง|เท่าไหร่|เท่าไร|เท่าไหน|กี่|ยังไง|อย่างไร|อะไร|ที่ไหน|วันไหน|เมื่อไหร่|เมื่อไร/

export function isQuestion(text: string): boolean {
  return QUESTION.test(normalize(text))
}
