import { HOWTO, type Block } from '../content/howto.ts'

const row = (cells: string[]) => `| ${cells.join(' | ')} |`

function toMarkdown(block: Block): string {
  if (typeof block === 'string') return block
  if ('steps' in block) return block.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')
  if ('code' in block) return `\`\`\`bash\n${block.code}\n\`\`\``
  if ('image' in block) return `![${block.alt}](../public/howto/${block.image}.jpg)`
  return [row(block.head), row(block.head.map(() => '---')), ...block.rows.map(row)].join('\n')
}

export function howtoMarkdown(): string {
  const parts = HOWTO.map((section, index) => [`## ${index + 1}. ${section.title}`, ...section.blocks.map(toMarkdown)].join('\n\n'))
  return ['# วิธีใช้', '<!-- สร้างจาก content/howto.ts ด้วย npm run docs อย่าแก้ไฟล์นี้ตรง ๆ -->', ...parts].join('\n\n') + '\n'
}
