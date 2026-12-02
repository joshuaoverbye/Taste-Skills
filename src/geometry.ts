import type { Box } from "./types"

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

export function isPin(box: Box): boolean {
  return box.w < 0.015 && box.h < 0.015
}

export function normalizeBox(a: { x: number; y: number }, b: { x: number; y: number }): Box {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x: clamp(x),
    y: clamp(y),
    w: clamp(Math.abs(a.x - b.x), 0, 1 - clamp(x)),
    h: clamp(Math.abs(a.y - b.y), 0, 1 - clamp(y)),
  }
}

export function placeName(box: Box): string {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const col = cx < 0.34 ? "left" : cx > 0.66 ? "right" : "center"
  const row = cy < 0.34 ? "top" : cy > 0.66 ? "bottom" : "middle"
  if (row === "middle" && col === "center") return "center"
  if (row === "middle") return col
  if (col === "center") return row
  return `${row} ${col}`
}

export function markLabel(box: Box | null): string {
  if (!box) return "Whole image"
  const place = placeName(box)
  return isPin(box) ? `Point · ${place}` : `Region · ${place}`
}

export function markSentence(box: Box | null): string {
  if (!box) return "About the whole image"
  const place = placeName(box)
  if (isPin(box)) {
    return `A point in the ${place} (${pct(box.x)} across, ${pct(box.y)} down)`
  }
  const x2 = box.x + box.w
  const y2 = box.y + box.h
  return `A region in the ${place} (${pct(box.x)}–${pct(x2)} across, ${pct(box.y)}–${pct(y2)} down)`
}

function pct(value: number): string {
  return `${Math.round(clamp(value) * 100)}%`
}
