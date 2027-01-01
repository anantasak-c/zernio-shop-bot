import { mkdirSync, writeFileSync } from 'node:fs'
import { howtoMarkdown } from '../lib/howto-markdown.ts'

mkdirSync('docs', { recursive: true })
writeFileSync('docs/HOWTO.md', howtoMarkdown())
console.log('สร้าง docs/HOWTO.md แล้ว')
