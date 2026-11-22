import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../lib/store'
import { localDateStr } from '../lib/utils'
import { buildCareRecord, careLogOn, isActiveCare, resolveCareItems } from '../lib/selfcare'
import type { CareLog } from '../types'

// NFC タグ（fitlog://care?item=bath）や、セルフケアの通知のボタン（&level=full など）から開いて、
// その場で記録する画面。タグは「かざすだけで最低ライン」、しっかりやった日だけ下のボタンで変える

type Phase = 'waiting' | 'done' | 'missing' | 'paused'

const LEVEL_LABEL: Record<CareLog['level'], string> = { min: '最低ライン', full: 'しっかり' }

/**
 * Drive の読み込みが終わるまで待つ。
 * 古いデータのまま保存すると、ほかの端末で入れた記録を Drive から消してしまうため
 */
async function waitForFreshData() {
  const store = useAppStore.getState()
  if (!store.isLoading) {
    await store.loadData()
    return
  }
  await new Promise<void>(resolve => {
    const unsub = useAppStore.subscribe(s => {
      if (!s.isLoading) { unsub(); resolve() }
    })
  })
}

export default function CareRecord() {
  const [params] = useSearchParams()
  const location = useLocation()
  const { data, saveData } = useAppStore()
  const itemId = params.get('item') ?? ''
  const requested: CareLog['level'] = params.get('level') === 'full' ? 'full' : 'min'
  const item = resolveCareItems(data).find(i => i.id === itemId)
  const today = localDateStr()
  const log = careLogOn(data, itemId, today)

  const [phase, setPhase] = useState<Phase>('waiting')
  const [busy, setBusy] = useState(false)
  // 同じ画面のままもう一度かざしたときも記録し直すよう、開き方（location.key）ごとに1回だけ処理する
  const handledKey = useRef<string | null>(null)

  useEffect(() => {
    if (handledKey.current === location.key) return
    handledKey.current = location.key
    setPhase('waiting')
    let cancelled = false
    waitForFreshData().then(async () => {
      if (cancelled) return
      const fresh = useAppStore.getState().data
      const target = resolveCareItems(fresh).find(i => i.id === itemId)
      if (!target) { setPhase('missing'); return }
      if (!isActiveCare(target)) { setPhase('paused'); return }
      // すでに「しっかり」で記録してある日に、タグで「最低ライン」に下げない
      const existing = careLogOn(fresh, itemId, today)
      if (!(existing?.level === 'full' && requested === 'min')) {
        const patch = buildCareRecord(fresh, itemId, requested, today)
        if (patch) await saveData(patch)
      }
      if (!cancelled) setPhase('done')
    })
    return () => { cancelled = true }
  }, [location.key, itemId, requested, today, saveData])

  const change = async (level: CareLog['level']) => {
    if (busy) return
    setBusy(true)
    try {
      const patch = buildCareRecord(useAppStore.getState().data, itemId, level, today)
      if (patch) await saveData(patch)
    } finally {
      setBusy(false)
    }
  }

  const other: CareLog['level'] = log?.level === 'full' ? 'min' : 'full'

  return (
    <div className="p-4 space-y-4">
      <div className="bg-white rounded-2xl p-6 shadow-sm text-center space-y-3">
        {phase === 'waiting' ? (
          <p className="text-sm text-gray-400 py-6">記録しています...</p>
        ) : phase === 'missing' ? (
          <p className="text-sm text-gray-600 py-4">
            このタグの項目（{itemId || '指定なし'}）が見つかりません。設定のセルフケアで、項目が消えていないか確かめてください。
          </p>
        ) : phase === 'paused' ? (
          <p className="text-sm text-gray-600 py-4">
            {item?.icon} {item?.label}は「お休み」になっているので、記録しませんでした。
          </p>
        ) : (
          <>
            <p className="text-4xl">{item?.icon}</p>
            <p className="text-lg font-bold text-gray-800">{item?.label}</p>
            <p className="text-sm text-sky-700">
              ✅ 今日の分を「{LEVEL_LABEL[log?.level ?? requested]}」で記録しました
            </p>
            {log && (
              <button
                onClick={() => change(other)}
                disabled={busy}
                className="mt-2 px-4 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sm text-sky-700 disabled:opacity-50"
              >
                「{LEVEL_LABEL[other]}」に変える
                {other === 'full' && item?.full ? `（${item.full}）` : ''}
              </button>
            )}
          </>
        )}
      </div>
      <div className="text-center">
        <Link to="/" className="text-xs text-gray-400 underline">ホームへ</Link>
      </div>
    </div>
  )
}
