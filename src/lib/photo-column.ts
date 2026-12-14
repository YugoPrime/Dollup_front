// Phone product page: the column of small photos down the left edge of the big
// photo (Rahvi, 14 Dec 2026). Customers didn't know they could swipe to the
// back and real photos, so every photo of the chosen colour shows here.

export type PhotoColumnLayout = {
  show: boolean
  thumbW: number
  thumbH: number
  gap: number
  /** Only 4+ photos may scroll. A 3-photo column fits the 480px hero exactly;
   *  as a scroll box it moved 6px and trapped page scrolls that started on it. */
  scroll: boolean
}

/** Up to 3 photos at the size Rahvi picked; 4+ smaller so the column stays above the name. */
export function photoColumnLayout(count: number): PhotoColumnLayout {
  if (count >= 4) return { show: true, thumbW: 44, thumbH: 56, gap: 8, scroll: true }
  return { show: count > 1, thumbW: 52, thumbH: 66, gap: 10, scroll: false }
}
