import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { mediaFolder } from './media.ts'
import { changeDraft, type ShopContent } from './shop.ts'

const samples = () => path.join(/* turbopackIgnore: true */ process.cwd(), 'samples')

export function readSample(): ShopContent {
  return JSON.parse(readFileSync(path.join(samples(), 'cookie-shop.json'), 'utf8')) as ShopContent
}

/** ใส่ร้านคุกกี้ตัวอย่างลงในฉบับร่าง ทับสิ่งที่ร่างไว้ */
export function loadSample(db: DatabaseSync): void {
  const folder = mediaFolder()
  mkdirSync(folder, { recursive: true })
  for (const file of readdirSync(path.join(samples(), 'media'))) {
    copyFileSync(path.join(samples(), 'media', file), path.join(folder, file))
  }
  changeDraft(db, readSample)
}
