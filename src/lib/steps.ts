import type { AppData } from '../types'

/** この歩数以上歩いた日は「運動した日」として数える（連続記録・ちょっとだけ運動の「済み」・運動のリマインダー） */
export const STEPS_EXERCISE_THRESHOLD = 5000

/** 体重がまだ記録されていないときに使う体重（kg） */
const DEFAULT_WEIGHT_KG = 60

/** 最新の体重（kg）。記録がなければ DEFAULT_WEIGHT_KG */
export function latestWeightKg(data: AppData): number {
  return data.bodyRecords.slice().sort((a, b) => b.date.localeCompare(a.date))[0]?.weight ?? DEFAULT_WEIGHT_KG
}

/** 歩数の消費カロリーの目安（体重 × 歩数 × 0.0005 kcal） */
export function stepsToKcal(steps: number, weightKg: number): number {
  return Math.round(steps * weightKg * 0.0005)
}

/** その日の歩数（記録がなければ 0） */
export function stepsOn(data: AppData, date: string): number {
  return (data.stepLogs ?? []).find(s => s.date === date)?.steps ?? 0
}

/** その日の歩数の消費カロリー */
export function stepsKcalOn(data: AppData, date: string): number {
  return stepsToKcal(stepsOn(data, date), latestWeightKg(data))
}

/** 運動に数える歩数を歩いた日の一覧 */
export function stepExerciseDates(data: AppData): string[] {
  return (data.stepLogs ?? []).filter(s => s.steps >= STEPS_EXERCISE_THRESHOLD).map(s => s.date)
}
