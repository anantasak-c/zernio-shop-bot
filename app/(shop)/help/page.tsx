import { HOWTO } from '../../../content/howto.ts'
import { HowtoBlocks } from '../../ui/howto.tsx'

export default function HelpPage() {
  return (
    <div className="help">
      <nav aria-label="หัวข้อในคู่มือ">
        <h1>วิธีใช้</h1>
        <ol>{HOWTO.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
      </nav>
      <div className="guide">
        {HOWTO.map((section) => (
          <section id={section.id} key={section.id}>
            <h2>{section.title}</h2>
            <HowtoBlocks blocks={section.blocks} />
          </section>
        ))}
      </div>
    </div>
  )
}
