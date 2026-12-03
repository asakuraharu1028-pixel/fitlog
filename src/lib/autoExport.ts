import type { AppData } from '../types'
import { buildCSV, csvFileName, CSV_KINDS, type CsvPeriod } from './csvExport'
import {
  ensureMyDriveFolder,
  listFileNamesInFolder,
  loadFileFromDrive,
  saveFileToDrive,
  uploadCsvToFolder,
} from './google'
import { localDateStr } from './utils'

/** マイドライブの書き出し先フォルダ名 */
export const AUTO_EXPORT_FOLDER = 'FitLog_CSV'

/** どの月・週まで書き出したかの記録（appDataFolder。Web と Android で共通） */
const STATE_FILE = 'csv-export-state.json'

/** 開かなかった月をさかのぼって書き出す上限 */
const MAX_BACKFILL_MONTHS = 12

/** 開かなかった週をさかのぼって書き出す上限 */
const MAX_BACKFILL_WEEKS = 4

/** 週次の CSV のファイル名の頭（`週次_YYYY-MM-DD_fitlog_<種類>.csv`。日付は週の初めの月曜） */
export const WEEKLY_PREFIX = '週次_'

interface ExportState {
  /** 月次の書き出しが済んだいちばん新しい月（'YYYY-MM'） */
  lastExportedMonth?: string
  /** 週次の書き出しが済んだいちばん新しい週の月曜（'YYYY-MM-DD'）。2026-11 に足した項目で、古い記録にはない */
  lastExportedWeek?: string
}

let running = false

/** 'YYYY-MM' に n か月足す（n は負でもよい） */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return `${ny}-${String(nm).padStart(2, '0')}`
}

/**
 * 書き出す月の一覧（古い順）。前月までで、まだ書き出していない月。
 * 開かなかった月があれば MAX_BACKFILL_MONTHS か月までさかのぼる
 */
export function monthsToExport(today: string, lastExportedMonth: string): string[] {
  const prev = addMonths(today.slice(0, 7), -1)
  const months: string[] = []
  for (let m = addMonths(lastExportedMonth, 1); m <= prev; m = addMonths(m, 1)) months.push(m)
  return months.slice(-MAX_BACKFILL_MONTHS)
}

/** 'YYYY-MM-DD' に n 日足す（n は負でもよい。ローカルの日付で数える） */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return localDateStr(new Date(y, m - 1, d + n))
}

/** date を含む週（月曜〜日曜）の月曜 */
export function mondayOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(y, m - 1, d).getDay() // 0 = 日曜
  return addDays(date, -((dow + 6) % 7))
}

/**
 * 書き出す週の月曜の一覧（古い順）。終わった週（今週より前）で、まだ書き出していない週。
 * 記録がないとき（初回）は、直近の終わった週だけ。開かなかった週は MAX_BACKFILL_WEEKS 週までさかのぼる
 */
export function weeksToExport(today: string, lastExportedWeek?: string): string[] {
  const prev = addDays(mondayOf(today), -7)
  if (!lastExportedWeek) return [prev]
  const weeks: string[] = []
  for (let w = addDays(mondayOf(lastExportedWeek), 7); w <= prev; w = addDays(w, 7)) weeks.push(w)
  return weeks.slice(-MAX_BACKFILL_WEEKS)
}

/**
 * アプリを開いたときに、まだ書き出していない CSV をマイドライブの FitLog_CSV フォルダに書き出す。
 * - 月次：月が変わってから初めて開いたときに、前月分を `YYYY-MM_fitlog_<種類>.csv`（YYYY-MM は中身の月）で
 * - 週次：週が変わってから初めて開いたときに、前の週（月曜〜日曜）の分を `週次_YYYY-MM-DD_fitlog_<種類>.csv`（日付は週の月曜）で
 * 書き出し済みかどうかは FitLog_CSV の中身ではなく appDataFolder の記録で判断するので、
 * 書き出した CSV を PC 側で別の場所へ移しても、もう一度書き出すことはない。
 * 途中で失敗したら記録を進めず、次に開いたときに残りを出す（FitLog_CSV に同じ名前があれば出さない）。
 */
export async function autoExportCSV(data: AppData): Promise<void> {
  if (running) return
  running = true
  try {
    const today = localDateStr()
    const state: ExportState = { ...(await loadFileFromDrive<ExportState>(STATE_FILE)) }
    // 片方の記録を進めるときに、もう片方の項目を消さないよう、いつも両方まとめて書く
    const saveState = (patch: ExportState) => {
      Object.assign(state, patch)
      return saveFileToDrive<ExportState>(STATE_FILE, state)
    }

    let folderId: string | undefined
    const getFolder = async () => (folderId ??= await ensureMyDriveFolder(AUTO_EXPORT_FOLDER))

    /** 全種類（CSV_KINDS）のうち、まだない分を出す。prefix は `YYYY-MM_` や `週次_YYYY-MM-DD_` */
    const exportAll = async (prefix: string, period: CsvPeriod) => {
      const folder = await getFolder()
      const existing = await listFileNamesInFolder(folder, prefix)
      for (const kind of CSV_KINDS) {
        const name = `${prefix}${csvFileName(kind)}`
        if (existing.includes(name)) continue
        await uploadCsvToFolder(folder, name, buildCSV(kind, data, period))
      }
    }

    // 月次と週次は別々に進める（片方が失敗しても、もう片方は出す）
    let firstError: unknown
    try {
      await exportMonthly(today, state, saveState, exportAll)
    } catch (e) {
      firstError = e
    }
    try {
      for (const monday of weeksToExport(today, state.lastExportedWeek)) {
        await exportAll(`${WEEKLY_PREFIX}${monday}_`, { from: monday, to: addDays(monday, 6) })
        await saveState({ lastExportedWeek: monday })
      }
    } catch (e) {
      firstError ??= e
    }
    if (firstError !== undefined) throw firstError
  } finally {
    running = false
  }
}

async function exportMonthly(
  today: string,
  state: ExportState,
  saveState: (patch: ExportState) => Promise<void>,
  exportAll: (prefix: string, period: CsvPeriod) => Promise<void>,
): Promise<void> {
  if (!state.lastExportedMonth) {
    // 記録がないとき（この仕組みに切り替えた直後・初めて使うとき）は、前月までを書き出し済みとして記録だけする。
    // 前月分は、それまでの全期間の書き出しで渡しているため。次の月初めから前月分を出す
    await saveState({ lastExportedMonth: addMonths(today.slice(0, 7), -1) })
    return
  }
  for (const month of monthsToExport(today, state.lastExportedMonth)) {
    await exportAll(`${month}_`, month)
    await saveState({ lastExportedMonth: month })
  }
}
