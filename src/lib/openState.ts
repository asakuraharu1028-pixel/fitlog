import { useState } from 'react'

const STORAGE_PREFIX = 'fitlog-open:'

function readOpen(id: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(STORAGE_PREFIX + id)
    return v == null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

/**
 * 開閉の状態。id ごとに端末（localStorage の `fitlog-open:<id>`）に覚えておく。
 * 覚えられないとき（プライベートモードなど）は fallback から始める
 */
export function useOpenState(id: string, fallback = false): [boolean, () => void] {
  const [open, setOpen] = useState(() => readOpen(id, fallback))
  const toggle = () => {
    const next = !open
    setOpen(next)
    try { localStorage.setItem(STORAGE_PREFIX + id, next ? '1' : '0') } catch { /* 覚えられなくても開閉はできる */ }
  }
  return [open, toggle]
}
