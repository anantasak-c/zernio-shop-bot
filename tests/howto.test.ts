import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DEPLOY, HOWTO } from '../content/howto.ts'
import { howtoMarkdown } from '../lib/howto-markdown.ts'
import { parseInline } from '../lib/markup.ts'

test('docs/HOWTO.md ตรงกับคู่มือในแอป ถ้าไม่ตรงให้รัน npm run docs', () => {
  assert.equal(readFileSync('docs/HOWTO.md', 'utf8'), howtoMarkdown())
})

test('ภาพทุกภาพในคู่มือมีไฟล์จริง', () => {
  const images = HOWTO.flatMap((section) => section.blocks.flatMap((block) => (typeof block === 'object' && 'image' in block ? [block.image] : [])))
  assert.ok(images.length >= 4)
  for (const image of images) assert.ok(existsSync(`public/howto/${image}.jpg`), image)
})

test('ลิงก์ในคู่มือเป็น https ทั้งหมด และปุ่มติดตั้งใน README ตรงกับคู่มือ', () => {
  const texts = JSON.stringify(HOWTO)
  const links = parseInline(texts).filter((part) => part.kind === 'link')
  assert.ok(links.length > 5)
  for (const link of links) assert.match(link.href!, /^https:\/\//)
  assert.ok(readFileSync('README.md', 'utf8').includes(DEPLOY))
})

test('แยกตัวหนา โค้ด และลิงก์ได้ครบโดยข้อความไม่หาย', () => {
  assert.deepEqual(parseInline('กด **บันทึก** แล้วพิมพ์ `npm start` หรือ [อ่านต่อ](https://a.b)'), [
    { text: 'กด ', kind: 'plain' }, { text: 'บันทึก', kind: 'bold' }, { text: ' แล้วพิมพ์ ', kind: 'plain' },
    { text: 'npm start', kind: 'code' }, { text: ' หรือ ', kind: 'plain' }, { text: 'อ่านต่อ', kind: 'link', href: 'https://a.b' },
  ])
})
