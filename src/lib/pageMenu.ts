import { create } from 'zustand'

/**
 * ヘッダー右上の「…」メニューを置く場所。
 * Layout がヘッダーの中の要素を ref で登録し、各画面の PageMenu がそこへ portal で描く
 */
export const useHeaderSlot = create<{ el: HTMLElement | null; setEl: (el: HTMLElement | null) => void }>(set => ({
  el: null,
  setEl: el => set({ el }),
}))
