import { section, type Block } from '../../content/howto.ts'
import { parseInline } from '../../lib/markup.ts'
import { Icon } from './icons.tsx'

function Text({ children }: { children: string }) {
  return parseInline(children).map((part, index) => {
    if (part.kind === 'bold') return <strong key={index}>{part.text}</strong>
    if (part.kind === 'code') return <code key={index}>{part.text}</code>
    if (part.kind === 'link') return <a key={index} href={part.href} target="_blank" rel="noreferrer">{part.text}</a>
    return part.text
  })
}

export function HowtoBlocks({ blocks, images = true }: { blocks: Block[]; images?: boolean }) {
  return blocks.map((block, index) => {
    if (typeof block === 'string') return <p key={index}><Text>{block}</Text></p>
    if ('steps' in block) return <ol key={index}>{block.steps.map((step) => <li key={step}><Text>{step}</Text></li>)}</ol>
    if ('code' in block) return <pre key={index} tabIndex={0}>{block.code}</pre>
    if ('image' in block) return images ? <img key={index} src={`/howto/${block.image}.jpg`} alt={block.alt} loading="lazy" /> : null
    return (
      <div className="table" key={index} tabIndex={0}>
        <table>
          <thead><tr>{block.head.map((cell) => <th key={cell}>{cell}</th>)}</tr></thead>
          <tbody>{block.rows.map((cells) => <tr key={cells[0]}>{cells.map((cell) => <td key={cell}><Text>{cell}</Text></td>)}</tr>)}</tbody>
        </table>
      </div>
    )
  })
}

/** ปุ่ม "ทำยังไง" เปิดคู่มือเฉพาะขั้นนั้นโดยไม่ต้องออกจากหน้า */
export function HowTo({ id, label = 'ทำยังไง', open = false }: { id: string; label?: string; open?: boolean }) {
  return (
    <details className="howto" open={open}>
      <summary><Icon name="help" size={18} />{label}</summary>
      <div className="guide"><HowtoBlocks blocks={section(id).blocks} images={false} /></div>
    </details>
  )
}
