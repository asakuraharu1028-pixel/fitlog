import { useMemo, useState } from 'react'
import { Check, Pencil, Search, Trash2, X } from 'lucide-react'
import type { FoodEntry, MealLog, MealSet } from '../types'

type MealType = MealLog['mealType']
const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '朝食', lunch: '昼食', dinner: '夕食', snack: '間食',
}
const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

/** 履歴の「よく食べる順」を数える日数 */
const FREQUENT_DAYS = 60

const sumCal = (items: FoodEntry[]) => Math.round(items.reduce((s, e) => s + e.calories, 0))

function Header({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm font-medium text-gray-600">{title}</span>
      <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={16} /></button>
    </div>
  )
}

/** セットの名前を入れて保存する小さなフォーム（食事の一覧・解析結果から使う） */
export function SaveAsSetForm({ defaultName, onSave, onCancel }: {
  defaultName: string
  onSave: (name: string) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(defaultName)
  return (
    <div className="flex items-center gap-2">
      <input
        value={name}
        onChange={e => setName(e.target.value)}
        placeholder="セットの名前（例：いつもの朝ごはん）"
        autoFocus
        className="flex-1 min-w-0 text-sm border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-400"
      />
      <button onClick={() => name.trim() && onSave(name.trim())} disabled={!name.trim()}
        className="shrink-0 bg-amber-500 text-white text-xs rounded-lg px-3 py-1.5 disabled:opacity-40 hover:bg-amber-600 transition">
        保存
      </button>
      <button onClick={onCancel} className="shrink-0 text-gray-400 hover:text-gray-600"><X size={16} /></button>
    </div>
  )
}

/** いつものセットから選ぶ */
export function MealSetMode({ sets, onPick, onRename, onDelete, onClose }: {
  sets: MealSet[]
  onPick: (set: MealSet) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const sorted = [...sets].sort((a, b) => a.name.localeCompare(b.name, 'ja'))

  return (
    <div className="space-y-3">
      <Header title="いつものセットから追加" onClose={onClose} />
      {sorted.length === 0 && (
        <p className="text-xs text-gray-400 leading-relaxed">
          まだセットがありません。下の「今日の食事」で記録した食事を開いて「セットに保存」を押すか、追加する前の画面で「セットとして保存」を押すと作れます。
        </p>
      )}
      {sorted.map(set => (
        <div key={set.id} className="border border-amber-100 rounded-xl px-3 py-2">
          {editingId === set.id ? (
            <div className="flex items-center gap-2">
              <input value={editName} onChange={e => setEditName(e.target.value)} autoFocus
                className="flex-1 min-w-0 text-sm border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-400" />
              <button onClick={() => { if (editName.trim()) { onRename(set.id, editName.trim()); setEditingId(null) } }}
                disabled={!editName.trim()} className="text-amber-600 disabled:opacity-40"><Check size={16} /></button>
              <button onClick={() => setEditingId(null)} className="text-gray-400"><X size={16} /></button>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              <button onClick={() => onPick(set)} className="flex-1 min-w-0 text-left">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-gray-700 truncate">{set.name}</span>
                  <span className="text-xs font-semibold text-amber-600 shrink-0">{sumCal(set.items)} kcal</span>
                </div>
                <p className="text-xs text-gray-400 truncate">{set.items.map(i => i.foodName).join('・')}</p>
              </button>
              <button onClick={() => { setEditingId(set.id); setEditName(set.name) }}
                className="text-gray-300 hover:text-gray-500 pt-0.5"><Pencil size={14} /></button>
              <button onClick={() => { if (confirm(`セット「${set.name}」を削除しますか？（記録した食事は残ります）`)) onDelete(set.id) }}
                className="text-gray-300 hover:text-red-400 pt-0.5"><Trash2 size={14} /></button>
            </div>
          )}
        </div>
      ))}
      {sorted.length > 0 && <p className="text-xs text-center text-gray-400">押すと中の品が並びます。量を直してから追加できます</p>}
    </div>
  )
}

interface HistoryFood {
  entry: FoodEntry
  lastDate: string
  recentCount: number
}

/** これまでの記録から選ぶ（品ごと／食事まるごと） */
export function MealHistoryMode({ mealLogs, today, mealType, excludeLogId, onPick, onClose }: {
  mealLogs: MealLog[]
  today: string
  mealType: MealType
  /** 今追加しようとしている日・区分の記録（自分自身はコピー元に出さない） */
  excludeLogId?: string
  onPick: (entries: FoodEntry[]) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'food' | 'meal'>('food')
  const [query, setQuery] = useState('')
  const [sameTypeOnly, setSameTypeOnly] = useState(true)
  const [added, setAdded] = useState<Set<string>>(new Set())

  const usable = useMemo(
    () => mealLogs.filter(m => !m.skipped && m.entries.length > 0 && m.date <= today),
    [mealLogs, today],
  )

  // 品ごと：名前でまとめ、いちばん新しい記録の量・栄養を使う
  const foods = useMemo(() => {
    const from = new Date(today + 'T00:00:00')
    from.setDate(from.getDate() - FREQUENT_DAYS)
    const fromStr = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`
    const map = new Map<string, HistoryFood>()
    for (const log of usable) {
      for (const e of log.entries) {
        const key = e.foodName.trim()
        if (!key) continue
        const cur = map.get(key)
        const inRecent = log.date >= fromStr ? 1 : 0
        if (!cur) {
          map.set(key, { entry: e, lastDate: log.date, recentCount: inRecent })
        } else {
          cur.recentCount += inRecent
          if (log.date > cur.lastDate) { cur.entry = e; cur.lastDate = log.date }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.recentCount - a.recentCount || b.lastDate.localeCompare(a.lastDate))
  }, [usable, today])

  const q = query.trim().toLowerCase()
  const shownFoods = q
    ? foods.filter(f => f.entry.foodName.toLowerCase().includes(q)).slice(0, 50)
    : foods.slice(0, 30)

  const meals = usable
    .filter(m => m.id !== excludeLogId && (!sameTypeOnly || m.mealType === mealType))
    .filter(m => !q || m.entries.some(e => e.foodName.toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || MEAL_ORDER.indexOf(a.mealType) - MEAL_ORDER.indexOf(b.mealType))
    .slice(0, 20)

  const dateLabel = (d: string) => {
    if (d === today) return '今日'
    const y = new Date(today + 'T00:00:00'); y.setDate(y.getDate() - 1)
    const yStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
    if (d === yStr) return '昨日'
    return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
  }

  return (
    <div className="space-y-3">
      <Header title="履歴から追加" onClose={onClose} />
      <div className="flex gap-2">
        {([['food', '品ごと'], ['meal', '食事まるごと']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`flex-1 py-1.5 text-xs rounded-lg transition ${tab === k ? 'bg-sky-500 text-white' : 'bg-gray-100 text-gray-500'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="relative">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="食品名で探す"
          className="w-full text-sm border border-gray-200 rounded-lg pl-8 pr-8 py-1.5 focus:outline-none focus:ring-2 focus:ring-sky-400" />
        {query && (
          <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={14} /></button>
        )}
      </div>

      {tab === 'food' ? (
        <>
          {!q && foods.length > 0 && <p className="text-xs text-gray-400">直近{FREQUENT_DAYS}日でよく食べた順。量と栄養は最後に記録したときのものです</p>}
          {shownFoods.length === 0 && <p className="text-xs text-gray-400 text-center py-2">{q ? '見つかりませんでした' : 'まだ記録がありません'}</p>}
          <div className="space-y-1.5">
            {shownFoods.map(f => {
              const key = f.entry.foodName.trim()
              const isAdded = added.has(key)
              return (
                <button key={key}
                  onClick={() => { onPick([f.entry]); setAdded(prev => new Set(prev).add(key)) }}
                  className={`w-full flex items-center justify-between gap-2 text-left border rounded-xl px-3 py-2 transition ${isAdded ? 'border-sky-300 bg-sky-50' : 'border-gray-100 hover:bg-gray-50'}`}>
                  <div className="min-w-0">
                    <p className="text-sm text-gray-700 truncate">{f.entry.foodName}</p>
                    <p className="text-xs text-gray-400">
                      {f.entry.grams}g・{f.entry.calories}kcal・最後 {dateLabel(f.lastDate)}{f.recentCount > 1 ? `・${f.recentCount}回` : ''}
                    </p>
                  </div>
                  {isAdded && <Check size={16} className="text-sky-500 shrink-0" />}
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 text-xs text-gray-500">
            <input type="checkbox" checked={sameTypeOnly} onChange={e => setSameTypeOnly(e.target.checked)} />
            {MEAL_LABELS[mealType]}だけ表示
          </label>
          {meals.length === 0 && <p className="text-xs text-gray-400 text-center py-2">見つかりませんでした</p>}
          <div className="space-y-1.5">
            {meals.map(m => (
              <button key={m.id} onClick={() => onPick(m.entries)}
                className="w-full text-left border border-gray-100 rounded-xl px-3 py-2 hover:bg-gray-50 transition">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-gray-700">{dateLabel(m.date)}の{MEAL_LABELS[m.mealType]}</span>
                  <span className="text-xs font-semibold text-sky-600 shrink-0">{sumCal(m.entries)} kcal</span>
                </div>
                <p className="text-xs text-gray-400 truncate">{m.entries.map(e => e.foodName).join('・')}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
