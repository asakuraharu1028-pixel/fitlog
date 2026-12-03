import type { AppData } from '../types'
import { resolveCareItems } from './selfcare'
import { latestWeightKg, stepsToKcal } from './steps'
import { daysBetween, predictNextPeriod } from './period'

/** 書き出す CSV の種類（ファイル名は `fitlog_<kind>.csv`） */
export type CsvKind = 'body' | 'meal' | 'exercise' | 'habit' | 'period'

export const CSV_KINDS: CsvKind[] = ['body', 'meal', 'exercise', 'habit', 'period']

export function csvFileName(kind: CsvKind): string {
  return `fitlog_${kind}.csv`
}

const BOM = '﻿'

function toCSV(rows: (string | number)[][], headers: string[]) {
  const lines = [headers.join(','), ...rows.map((r) => r.join(','))]
  return BOM + lines.join('\n')
}

/** 日付の範囲（'YYYY-MM-DD'。from も to も含む） */
export interface DateRange {
  from: string
  to: string
}

/** 絞り込みの条件。'YYYY-MM' はその月、DateRange はその範囲、指定なしは全期間 */
export type CsvPeriod = string | DateRange

/** period に入る日付だけを残す */
function inPeriod(date: string, period?: CsvPeriod): boolean {
  if (!period) return true
  if (typeof period === 'string') return date.startsWith(period + '-')
  const day = date.slice(0, 10)
  return day >= period.from && day <= period.to
}

/**
 * 体重・体組成と睡眠時間。睡眠時間はその日（就寝日）の合計（分）。
 * 同じ日に体重の記録が複数あるときは最初の行にだけ入れ、体重を記録していない日は体重の列を空にした行で出す
 */
function bodyCSV(data: AppData, period?: CsvPeriod): string {
  const sleepByDate = new Map<string, number>()
  ;(data.sleepLogs ?? [])
    .filter((s) => inPeriod(s.date, period))
    .forEach((s) => sleepByDate.set(s.date, (sleepByDate.get(s.date) ?? 0) + s.durationMin))

  const sleepWritten = new Set<string>()
  const sleepCell = (date: string): number | '' => {
    const min = sleepByDate.get(date)
    if (min === undefined || sleepWritten.has(date)) return ''
    sleepWritten.add(date)
    return Math.round(min)
  }

  const bodyRows = data.bodyRecords
    .filter((r) => inPeriod(r.date, period))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => [r.date, r.weight, r.bodyFatPct ?? '', r.bmi ?? '', sleepCell(r.date)])
  const sleepOnlyRows = [...sleepByDate.keys()]
    .filter((date) => !sleepWritten.has(date))
    .map((date) => [date, '', '', '', sleepCell(date)])

  // sort は安定なので、同じ日の中では体重の行の順（睡眠時間を入れた行が先）が保たれる
  const rows = [...bodyRows, ...sleepOnlyRows].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  return toCSV(rows, ['日付', '体重(kg)', '体脂肪率(%)', 'BMI', '睡眠時間(分)'])
}

function mealCSV(data: AppData, period?: CsvPeriod): string {
  const rows: (string | number)[][] = []
  data.mealLogs
    .filter((log) => inPeriod(log.date, period))
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((log) => {
      log.entries.forEach((e) => {
        rows.push([log.date, log.mealType, e.foodName, e.grams, e.calories, e.protein, e.fat, e.carbs])
      })
    })
  return toCSV(rows, ['日付', '食事タイプ', '食品名', '量(g)', 'カロリー(kcal)', 'タンパク質(g)', '脂質(g)', '炭水化物(g)'])
}

function exerciseCSV(data: AppData, period?: CsvPeriod): string {
  const cardioRows = data.cardioLogs
    .filter((c) => inPeriod(c.date, period))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => [c.date, '有酸素', c.name, `${c.durationMin}分`, c.caloriesBurned, ''])
  const strengthRows = data.strengthLogs
    .filter((s) => inPeriod(s.date, period))
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((s) =>
      s.sets.map((set, i) => [s.date, '筋トレ', s.name, `セット${i + 1}`, set.weight, set.reps])
    )
  // 歩数：歩数のある日に1行（消費kcal は体重 × 歩数 × 0.0005 の目安）
  const weightKg = latestWeightKg(data)
  const stepRows = (data.stepLogs ?? [])
    .filter((s) => s.steps > 0 && inPeriod(s.date, period))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => [s.date, '歩数', '歩数', `${s.steps}歩`, stepsToKcal(s.steps, weightKg), ''])
  return toCSV([...cardioRows, ...strengthRows, ...stepRows],
    ['日付', '種別', '種目', '時間/セット', '重量/消費kcal', '回数/秒数'])
}

function habitCSV(data: AppData, period?: CsvPeriod): string {
  const labels = new Map(resolveCareItems(data).map((item) => [item.id, item.label]))
  const rows = (data.careLogs ?? [])
    .filter((l) => inPeriod(l.date, period))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((l) => [
      l.date,
      labels.get(l.itemId) ?? l.itemId,
      l.level === 'full' ? 'しっかり' : '最低ライン',
    ])
  return toCSV(rows, ['日付', '習慣', '実施レベル'])
}

/**
 * 生理の記録。次回の予測に使えるよう、period に関わらずいつも全期間の記録を出す（週次の CSV だけでも周期が分かるように）。
 * 記録の行は開始日の古い順で、前回からの日数は1つ前の開始日からの日数。
 * 最後に、体重の画面と同じ計算の次回予測（最新の開始日 + 平均周期）を種別「予測」の行で出す（記録がなければ出さない）
 */
function periodCSV(data: AppData): string {
  const logs = [...(data.periodLogs ?? [])].sort((a, b) => a.startDate.localeCompare(b.startDate))
  const rows: (string | number)[][] = logs.map((p, i) => [
    '記録',
    p.startDate,
    p.endDate ?? '',
    i > 0 ? daysBetween(logs[i - 1].startDate, p.startDate) : '',
  ])
  const next = predictNextPeriod(logs)
  if (next) rows.push(['予測', next, '', daysBetween(logs[logs.length - 1].startDate, next)])
  return toCSV(rows, ['種別', '開始日', '終了日', '前回からの日数'])
}

/**
 * CSV の中身（BOM つき）を作る。period に 'YYYY-MM' を渡すとその月の分だけ、
 * { from, to }（'YYYY-MM-DD'）を渡すとその範囲の分だけ、渡さなければ全期間。
 * 自動書き出しは前月分と前の週の分、レポート画面の手動出力は全期間。period（生理）だけは period によらずいつも全期間
 */
export function buildCSV(kind: CsvKind, data: AppData, period?: CsvPeriod): string {
  switch (kind) {
    case 'body': return bodyCSV(data, period)
    case 'meal': return mealCSV(data, period)
    case 'exercise': return exerciseCSV(data, period)
    case 'habit': return habitCSV(data, period)
    case 'period': return periodCSV(data)
  }
}

/**
 * 端末にダウンロードする（レポート画面の手動出力）。
 * 画面にボタンを足さないため、body のボタンでは生理（period）の CSV も一緒に出す
 */
export function downloadCSV(kind: CsvKind, data: AppData) {
  downloadOne(kind, data)
  if (kind === 'body') downloadOne('period', data)
}

function downloadOne(kind: CsvKind, data: AppData) {
  const blob = new Blob([buildCSV(kind, data)], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = csvFileName(kind)
  a.click()
  URL.revokeObjectURL(url)
}
