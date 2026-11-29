import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { useOpenState } from '../lib/openState'

/**
 * 見出しを押すと開閉するカード。見出しには要点（summary）だけを出す。
 * 開いた・閉じたは id ごとに端末に覚えておく（lib/openState.ts）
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
  const [open, toggle] = useOpenState(id, defaultOpen)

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

/**
 * 自分で見出しを持つカード（セルフケアなど）の見出しを、開閉ボタンにする部品。
 * 閉じているときだけ summary を見出しの横に出す。右側のボタン類は呼び出し側で並べる
 */
export function CardToggleTitle({
  icon, title, summary, open, onToggle,
}: {
  icon: ReactNode
  title: string
  summary?: ReactNode
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
    >
      {icon}
      <h2 className="font-semibold text-gray-700 shrink-0">{title}</h2>
      {!open && summary != null && (
        <span className="min-w-0 text-sm text-gray-400 truncate ml-1">{summary}</span>
      )}
      <ChevronDown size={16} className={`text-gray-300 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
    </button>
  )
}
