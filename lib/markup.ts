export type Inline = { text: string; kind: 'plain' | 'bold' | 'code' | 'link'; href?: string }

const TOKEN = /\*\*(.+?)\*\*|`(.+?)`|\[(.+?)\]\((.+?)\)/g

/** แยกข้อความในคู่มือเป็นส่วน ๆ เพื่อแสดงในหน้าเว็บโดยไม่ต้องแทรก HTML */
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = []
  let cursor = 0
  for (const match of text.matchAll(TOKEN)) {
    if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index), kind: 'plain' })
    const [, bold, code, label, href] = match
    if (bold !== undefined) parts.push({ text: bold, kind: 'bold' })
    else if (code !== undefined) parts.push({ text: code, kind: 'code' })
    else parts.push({ text: label!, kind: 'link', href: href! })
    cursor = match.index + match[0].length
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), kind: 'plain' })
  return parts
}
