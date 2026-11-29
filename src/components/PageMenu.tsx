import { useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { useHeaderSlot } from '../lib/pageMenu'

export interface PageMenuItem {
  id: string
  label: string
  icon: LucideIcon
  onSelect: () => void
}

/**
 * 画面ごとの右上メニュー（「…」ボタン）。
 * たまにしか使わない機能をここへ入れて、画面の本体をすっきりさせる
 */
export default function PageMenu({ items }: { items: PageMenuItem[] }) {
  const slot = useHeaderSlot(s => s.el)
  const [open, setOpen] = useState(false)
  if (!slot || items.length === 0) return null

  return createPortal(
    <div className="relative">
      <button
        type="button"
        aria-label="この画面のメニュー"
        onClick={() => setOpen(o => !o)}
        className={`flex items-center justify-center w-9 h-9 rounded-full transition ${open ? 'bg-gray-100 text-gray-700' : 'text-gray-500 hover:bg-gray-100'}`}
      >
        <MoreHorizontal size={22} />
      </button>
      {open && (
        <>
          {/* 外側を押したら閉じる */}
          <button type="button" aria-label="メニューを閉じる" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-30 w-56 bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
            {items.map(({ id, label, icon: Icon, onSelect }) => (
              <button
                key={id}
                type="button"
                onClick={() => { setOpen(false); onSelect() }}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 text-left border-b border-gray-50 last:border-0 hover:bg-gray-50 active:bg-gray-50"
              >
                <Icon size={18} className="text-gray-400 shrink-0" />
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>,
    slot,
  )
}
