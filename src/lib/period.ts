import type { PeriodLog } from '../types'
import { localDateStr } from './utils'

/** 平均生理周期（直近5件から計算、データ不足時はデフォルト28日） */
export function calcAvgCycle(logs: PeriodLog[]): number {
  const sorted = [...logs].sort((a, b) => a.startDate.localeCompare(b.startDate))
  if (sorted.length < 2) return 28
  const diffs: number[] = []
  // 注意：古い順に並べた先頭から数えているので、実際は「最も古い5件」の平均になっている（体重の画面と同じ計算）
  for (let i = 1; i < Math.min(sorted.length, 6); i++) {
    diffs.push(daysBetween(sorted[i - 1].startDate, sorted[i].startDate))
  }
  return Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length)
}

/** 'YYYY-MM-DD' どうしの日数の差（to - from） */
export function daysBetween(from: string, to: string): number {
  return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000)
}

/** 次回の生理開始日の予測（最新の開始日 + 平均周期）。記録がなければ null */
export function predictNextPeriod(logs: PeriodLog[]): string | null {
  if (logs.length === 0) return null
  const latest = logs.reduce((a, b) => (b.startDate > a.startDate ? b : a))
  const d = new Date(latest.startDate)
  d.setDate(d.getDate() + calcAvgCycle(logs))
  return localDateStr(d)
}
