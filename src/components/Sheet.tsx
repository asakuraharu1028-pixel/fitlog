import type { ReactNode } from 'react'
import { X } from 'lucide-react'

/** 下から出る画面。右上メニューから開いた機能を表示する */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="w-full max-w-lg bg-gray-50 rounded-t-3xl max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2 shrink-0">
          <p className="text-base font-bold text-gray-800">{title}</p>
          <button type="button" aria-label="閉じる" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] space-y-3">
          {children}
        </div>
      </div>
    </div>
  )
}
