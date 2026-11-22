import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Nfc } from 'lucide-react'
import { isNative } from '../lib/auth'
import { useAppStore } from '../lib/store'
import { careTagUri, isActiveCare, resolveCareItems } from '../lib/selfcare'
import { onNfcWriteResult, startNfcWrite, stopNfcWrite, type NfcWriteResult } from '../lib/widget'
import type { CareItem } from '../types'

// セルフケアの NFC タグを書き込む画面。お休み中でない項目を選んで、かざしたタグに fitlog://care?item=… を書く。
// 日用品のタグと違って家計簿の「NFCタグ」シートは使わず、アプリの中だけで扱う

type NfcState = 'starting' | 'ready' | 'off' | 'unavailable'

const ERROR_TEXT: Record<NonNullable<NfcWriteResult['error']>, string> = {
  'read-only': 'このタグは書き込み禁止（ロック済み）です。別のタグを使ってください',
  'too-small': 'このタグは容量が足りません。別のタグを使ってください',
  'not-ndef': 'このタグには書き込めません（対応していない種類です）',
  io: '書き込みの途中でタグが離れました。もう一度、しばらくかざしたままにしてください',
}

export default function CareTags() {
  const { data } = useAppStore()
  const items = resolveCareItems(data).filter(isActiveCare)
  const [currentId, setCurrentId] = useState<string | null>(items[0]?.id ?? null)
  const current = items.find(i => i.id === currentId) ?? items[0] ?? null
  const [nfc, setNfc] = useState<NfcState>('starting')
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)

  // NFC の結果はネイティブから届くので、今の書き込み先を ref で持つ
  const currentRef = useRef<CareItem | null>(current)
  useEffect(() => { currentRef.current = current })

  const arm = useCallback((id: string | null) => {
    if (!isNative) return
    if (!id) {
      stopNfcWrite().catch(() => {})
      return
    }
    startNfcWrite(careTagUri(id))
      .then(r => setNfc(!r.available ? 'unavailable' : r.enabled ? 'ready' : 'off'))
      .catch(() => setNfc('unavailable'))
  }, [])

  // 項目の配列は描画のたびに作り直されるので、ID が変わったときだけ書き込む内容を変える
  const currentKey = current?.id ?? null
  useEffect(() => { arm(currentKey) }, [currentKey, arm])

  // 画面を離れたら書き込みモードを終える（タグをかざすと、また記録の画面が開くようになる）
  useEffect(() => () => { stopNfcWrite().catch(() => {}) }, [])

  useEffect(() => {
    const sub = onNfcWriteResult(result => {
      const item = currentRef.current
      if (!item || result.uri !== careTagUri(item.id)) return
      if (!result.ok) {
        setMessage({ text: ERROR_TEXT[result.error ?? 'io'] ?? ERROR_TEXT.io, ok: false })
        return
      }
      setMessage({ text: `${item.label} のタグを書き込みました。貼る場所に貼ってください`, ok: true })
    })
    return () => { sub.then(s => s.remove()).catch(() => {}) }
  }, [])

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-1.5 px-1">
        <Nfc size={18} className="text-sky-500" />
        <h1 className="text-lg font-bold text-gray-800 flex-1">セルフケアのタグを書き込む</h1>
        <Link to="/settings?s=habit" className="text-xs text-gray-400 underline">設定へ</Link>
      </div>

      {!isNative ? (
        <p className="text-sm text-gray-500 px-1">タグの書き込みは Android アプリでだけ使えます。</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500 px-1">育成中・定着済みの項目がありません。設定で項目を「育成中」にしてください。</p>
      ) : (
        <>
          <div className={`rounded-2xl p-5 shadow-sm text-center border ${current ? 'bg-sky-50 border-sky-200' : 'bg-white border-transparent'}`}>
            {nfc === 'unavailable' ? (
              <p className="text-sm text-gray-600">この端末では NFC を使えません。</p>
            ) : nfc === 'off' ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">NFC がオフになっています。設定で NFC をオンにしてから押してください。</p>
                <button onClick={() => arm(currentKey)} className="px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm text-gray-600">
                  もう一度確かめる
                </button>
              </div>
            ) : current ? (
              <>
                <p className="text-xs text-sky-700">次にかざすタグ</p>
                <p className="text-2xl font-bold text-gray-800 mt-1">{current.icon} {current.label}</p>
                <p className="text-xs text-gray-500 mt-1">かざすと「最低ライン」で記録されるタグになります</p>
                <p className="text-sm text-sky-700 mt-4">スマホの背面にタグを当てて、書き込めるまで動かさない</p>
              </>
            ) : null}
          </div>

          {message && (
            <p className={`text-sm text-center ${message.ok ? 'text-green-700' : 'text-red-600'}`}>
              {message.ok ? '✅ ' : '⚠️ '}{message.text}
            </p>
          )}

          {items.length > 1 && (
            <ul className="bg-white rounded-2xl shadow-sm divide-y divide-gray-100 overflow-hidden">
              {items.map(i => (
                <li key={i.id}>
                  <button
                    onClick={() => { setMessage(null); setCurrentId(i.id) }}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left ${i.id === currentId ? 'bg-sky-50' : ''}`}
                  >
                    <span className="text-lg">{i.icon}</span>
                    <span className="flex-1 text-sm text-gray-700">{i.label}</span>
                    {i.id === currentId && <span className="text-xs text-sky-700">次</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
