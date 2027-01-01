import type { ReactNode } from 'react'

const PATHS = {
  orders: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3.5 5h5m-5 4h5" />,
  products: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9m0-9L4 7.5" />,
  answers: <path d="M4 5h16v11H9l-5 4V5Zm4.5 4h7m-7 3.5h4" />,
  shortcuts: <path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" />,
  connect: <path d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v4" />,
  help: <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2Zm0 0v14" />,
  settings: (
    <>
      <path d="M4 7h9m5 0h2M4 17h2m5 0h9" />
      <circle cx="15.5" cy="7" r="2.5" />
      <circle cx="8.5" cy="17" r="2.5" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  back: <path d="m14 6-6 6 6 6" />,
  image: (
    <>
      <path d="M4 5h16v14H4V5Zm0 11 5-5 4 4 3-3 4 4" />
      <circle cx="15" cy="9" r="1.2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  send: <path d="M4 12 20 4l-5 16-3.5-6.5L4 12Z" />,
  external: <path d="M13 5h6v6m0-6-9 9M10 6H5v13h13v-5" />,
  alert: <path d="M12 4 3 20h18L12 4Zm0 6v4.5m0 2.5v.2" />,
  person: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.5-4 3.3-6 7-6s6.500 2 7 6" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
