import type { Product, ShopContent } from './shop.ts'

export type Card = { title: string; subtitle: string; image: string; button: string; payload: string }
/** หนึ่งข้อความที่บอทจะส่ง ข้อความธรรมดาเป็น string */
export type OutMessage = string | { image: string } | { cards: Card[]; platform: string }

// ขีดจำกัดของการ์ดใน Messenger และ Instagram
const CARDS_PER_ROW = 10
const MAX_CARD_TEXT = 80
const MAX_BUTTON = 20
const MAX_TEXT = 1000

const PRODUCT_PAYLOAD = 'product:'
const baht = new Intl.NumberFormat('th-TH')

const cut = (text: string, length: number) => {
  const letters = [...text]
  return letters.length <= length ? text : `${letters.slice(0, length - 1).join('').trimEnd()}…`
}

export function priceLine(product: Product): string {
  return product.sizes.map((size) => `${size.label ? `${size.label} ` : ''}${baht.format(size.price)} บาท`).join(' · ')
}

export function buttonTitle(product: Product): string {
  return cut(`สนใจ${product.name}`, MAX_BUTTON)
}

export function toCard(product: Product): Card {
  return {
    title: cut(product.name, MAX_CARD_TEXT),
    subtitle: cut(priceLine(product), MAX_CARD_TEXT),
    image: product.image,
    button: buttonTitle(product),
    payload: `${PRODUCT_PAYLOAD}${product.id}`,
  }
}

export const onSale = (content: ShopContent) => content.products.filter((product) => product.onSale)

/** ชื่อหมวดเรียงตามสินค้าชิ้นแรกของหมวด */
export function groupsOf(products: readonly Product[]): [group: string, products: Product[]][] {
  const groups = new Map<string, Product[]>()
  for (const product of products) groups.set(product.group, [...(groups.get(product.group) ?? []), product])
  return [...groups]
}

function chunk<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))
}

/** ช่องทางที่ไม่มีการ์ดให้ปัด ส่งเป็นข้อความแทน */
function asText(products: Product[]): string[] {
  const pages: string[] = []
  for (const line of products.map((product) => `• ${product.name} ${priceLine(product)}`)) {
    const last = pages.at(-1)
    if (last !== undefined && last.length + line.length + 1 <= MAX_TEXT) pages[pages.length - 1] = `${last}\n${line}`
    else pages.push(cut(line, MAX_TEXT))
  }
  return pages
}

export function catalogMessages(content: ShopContent, platform: string): OutMessage[] {
  const messages: OutMessage[] = []
  const groups = groupsOf(onSale(content))
  const hasCards = platform === 'facebook' || platform === 'instagram'
  for (const [group, products] of groups) {
    if (group) messages.push(group)
    if (hasCards) messages.push(...chunk(products.map(toCard), CARDS_PER_ROW).map((cards) => ({ cards, platform })))
    else messages.push(...asText(products))
  }
  if (messages.length > 0 && content.catalogClosing.trim()) messages.push(content.catalogClosing)
  return messages
}

/** ตอบเมื่อลูกค้าสนใจสินค้าชิ้นเดียว */
export function productMessages(content: Pick<ShopContent, 'priceClosing'>, product: Product): OutMessage[] {
  const prices = product.sizes.map((size) => `${size.label || 'ราคา'} ${baht.format(size.price)} บาท`)
  const text = [product.name, ...prices, product.note, content.priceClosing].filter((part) => part.trim()).join('\n')
  return [cut(text, MAX_TEXT)]
}

export function productFromPayload(content: ShopContent, payload: string): Product | null {
  if (!payload.startsWith(PRODUCT_PAYLOAD)) return null
  const id = payload.slice(PRODUCT_PAYLOAD.length)
  return onSale(content).find((product) => product.id === id) ?? null
}

/** อ่านเป็นข้อความบรรทัดเดียว ใช้ในรายการที่บอทตอบไปแล้ว */
export function describe(message: OutMessage): string {
  if (typeof message === 'string') return message
  return 'image' in message ? '[รูป]' : `[การ์ดสินค้า ${message.cards.length} ใบ: ${message.cards.map((card) => card.title).join(', ')}]`
}
