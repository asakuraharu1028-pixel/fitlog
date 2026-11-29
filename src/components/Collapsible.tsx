import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

const STORAGE_PREFIX = 'fitlog-open:'

function readOpen(id: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(STORAGE_PREFIX + id)
    return v == null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

/**
 * 見出しを押すと開閉するカード。見出しには要点（summary）だけを出す。
 * 開いた・閉じたは id ごとに端末（localStorage）に覚えておく
 */
export default function Collapsible({
  id, title, summary, defaultOpen = false, children,
}: {
  id: string
  title: string
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(() => readOpen(id, defaultOpen))

  const toggle = () => {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(STORAGE_PREFIX + id, next ? '1' : '0') } catch { /* 覚えられなくても開閉はできる */ }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-gray-50 active:bg-gray-50 transition"
      >
        <span className="font-semibold text-gray-700 shrink-0">{title}</span>
        <span className="flex-1 min-w-0 text-sm text-gray-400 truncate">{summary}</span>
        <ChevronDown size={18} className={`text-gray-300 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t border-gray-100">{children}</div>}
    </div>
  )
}
