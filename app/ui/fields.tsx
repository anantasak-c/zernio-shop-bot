'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { uploadImage } from '../shop-actions.ts'
import { Icon } from './icons.tsx'

export function SubmitButton({ children, busy, className = 'primary', ...rest }: { children: ReactNode; busy: string; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus()
  return (
    <button className={className} disabled={pending} {...rest}>
      {pending ? busy : children}
    </button>
  )
}

/** กันเผลอออกจากหน้าโดยยังไม่ได้บันทึก */
export function useUnsaved(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    const question = 'ยังไม่ได้บันทึก ออกจากหน้านี้เลยไหม'
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.('a[href]')
      if (link && !link.getAttribute('target') && !window.confirm(question)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])
}

// ---------- คำหลายคำ ----------

type WordsProps = { name: string; label: string; hint?: string; words: string[]; onChange: (words: string[]) => void; placeholder?: string }

export function WordsField({ name, label, hint, words, onChange, placeholder = 'พิมพ์คำแล้วกด Enter' }: WordsProps) {
  const id = useId()
  const [typing, setTyping] = useState('')
  const input = useRef<HTMLInputElement>(null)

  function add(text: string) {
    const fresh = text.split(/[,\n]/).map((word) => word.trim()).filter((word) => word && !words.includes(word))
    if (fresh.length > 0) onChange([...words, ...new Set(fresh)])
    setTyping('')
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      add(typing)
    } else if (event.key === 'Backspace' && !typing && words.length > 0) {
      onChange(words.slice(0, -1))
    }
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      <div className="words" onClick={(event) => event.target === event.currentTarget && input.current?.focus()}>
        {words.map((word) => (
          <span className="word" key={word}>
            <input type="hidden" name={name} value={word} />
            {word}
            <button type="button" aria-label={`ลบคำว่า ${word}`} onClick={() => onChange(words.filter((other) => other !== word))}>
              <Icon name="close" size={14} />
            </button>
          </span>
        ))}
        <input
          ref={input}
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={typing}
          placeholder={words.length === 0 ? placeholder : 'เพิ่มคำ'}
          enterKeyHint="done"
          onChange={(event) => setTyping(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text')
            if (!/[,\n]/.test(text)) return
            event.preventDefault()
            add(text)
          }}
          onBlur={() => typing.trim() && add(typing)}
        />
      </div>
    </div>
  )
}

// ---------- รูป ----------

/** square ตัดกลางเป็นจัตุรัสสำหรับการ์ดสินค้า, whole เก็บทั้งรูปสำหรับ QR และแผนที่ */
type Shape = 'square' | 'whole'
const LONGEST_SIDE = 1000

async function toJpeg(file: File, shape: Shape): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const side = Math.min(picture.width, picture.height)
  const source = shape === 'square'
    ? { x: (picture.width - side) / 2, y: (picture.height - side) / 2, width: side, height: side }
    : { x: 0, y: 0, width: picture.width, height: picture.height }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(source.width * scale)
  canvas.height = Math.round(source.height * scale)
  const context = canvas.getContext('2d')!
  // รูปพื้นใสจะได้พื้นขาว ไม่ใช่ดำ
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(picture, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty'))), 'image/jpeg', 0.86)
  })
}

type ImageProps = { name: string; label: string; hint?: string; image: string; shape: Shape; onChange: (image: string) => void }

export function ImageField({ name, label, hint, image, shape, onChange }: ImageProps) {
  const id = useId()
  const [state, setState] = useState<'idle' | 'busy'>('idle')
  const [problem, setProblem] = useState('')

  async function upload(file: File | undefined) {
    if (!file) return
    setProblem('')
    setState('busy')
    try {
      const form = new FormData()
      form.set('file', await toJpeg(file, shape).catch(() => {
        throw new Error('เปิดไฟล์นี้ไม่ได้ ใช้รูป JPG หรือ PNG')
      }))
      const result = await uploadImage(form)
      if (result.error !== undefined) setProblem(result.error)
      else onChange(result.image)
    } catch (error) {
      setProblem((error as Error).message || 'อัปโหลดไม่สำเร็จ ลองใหม่อีกครั้ง')
    } finally {
      setState('idle')
    }
  }
  return (
    <div className="field">
      <span className="label" id={`${id}-label`}>{label}</span>
      {hint && <p className="hint">{hint}</p>}
      <input type="hidden" name={name} value={image} />
      <div className="image-field">
        {image ? <img src={`/media/${image}`} alt="" className={shape} /> : <span className="no-image"><Icon name="image" size={28} /></span>}
        <div className="buttons">
          <label className="button">
            {state === 'busy' ? 'กำลังอัปโหลด…' : image ? 'เปลี่ยนรูป' : 'เลือกรูป'}
            <input
              type="file"
              className="visually-hidden"
              accept="image/*"
              aria-labelledby={`${id}-label`}
              disabled={state === 'busy'}
              onChange={(event) => {
                void upload(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
          {image && (
            <button type="button" className="quiet" onClick={() => onChange('')}>
              เอารูปออก
            </button>
          )}
        </div>
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  )
}
