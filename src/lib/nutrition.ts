import type { BodyRecord } from '../types'

/** 除脂肪体重 1kg あたりのタンパク質の目標（g） */
const PROTEIN_PER_LEAN_KG_LOW  = 1.6
const PROTEIN_PER_LEAN_KG_HIGH = 2.0

/**
 * タンパク質の目標レンジ（g/日）。
 * 体重そのものではなく、除脂肪体重（体重 ×（1 − 体脂肪率））に 1.6〜2.0g を掛ける。
 * 体脂肪の多い体格では、体重ベースだと必要な量より大きく出すぎるため（2026-12-04 に変更）。
 * - 体重は最新の記録、体脂肪率は記録のある中で最新のものを使う
 * - 体脂肪率の記録がないときは、体重 × 1.6〜2.0g（変更前と同じ）
 * - 体重の記録がないときは fallbackWeightKg を使い、それもなければ null
 */
export function proteinTargetRange(
  bodyRecords: BodyRecord[],
  fallbackWeightKg?: number,
): { low: number; high: number } | null {
  const sorted = bodyRecords.slice().sort((a, b) => b.date.localeCompare(a.date))
  const weightKg = sorted[0]?.weight ?? fallbackWeightKg
  if (!weightKg) return null
  const bodyFatPct = sorted.find(r => r.bodyFatPct != null && r.bodyFatPct > 0 && r.bodyFatPct < 70)?.bodyFatPct
  const baseKg = bodyFatPct != null ? weightKg * (1 - bodyFatPct / 100) : weightKg
  return {
    low:  Math.round(baseKg * PROTEIN_PER_LEAN_KG_LOW),
    high: Math.round(baseKg * PROTEIN_PER_LEAN_KG_HIGH),
  }
}
