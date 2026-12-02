import { summaryFromReading } from "./combine"

type Sample = {
  width: number
  height: number
  colors: string[]
  luminance: number
  spread: number
  saturation: number
  edges: number
}

export async function measureBlob(blob: Blob): Promise<{
  width: number
  height: number
  reading: string
  summary: string
}> {
  const bitmap = await createImageBitmap(blob)
  try {
    const sample = sampleBitmap(bitmap)
    const reading = renderReading(sample)
    return {
      width: bitmap.width,
      height: bitmap.height,
      reading,
      summary: summaryFromReading(reading),
    }
  } finally {
    bitmap.close()
  }
}

function sampleBitmap(bitmap: ImageBitmap): Sample {
  const size = 72
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) {
    return {
      width: bitmap.width,
      height: bitmap.height,
      colors: ["#888888"],
      luminance: 0.5,
      spread: 0,
      saturation: 0,
      edges: 0,
    }
  }
  context.drawImage(bitmap, 0, 0, size, size)
  const { data } = context.getImageData(0, 0, size, size)
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>()
  const lumas: number[] = []
  const sats: number[] = []
  let edge = 0
  let edgeCount = 0

  const lumaAt = (x: number, y: number) => {
    const i = (y * size + x) * 4
    return (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
  }

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      sats.push(max === 0 ? 0 : (max - min) / max)
      lumas.push((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255)
      const qr = Math.round(r / 28) * 28
      const qg = Math.round(g / 28) * 28
      const qb = Math.round(b / 28) * 28
      const key = `${qr},${qg},${qb}`
      const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
      bucket.count += 1
      bucket.r += r
      bucket.g += g
      bucket.b += b
      buckets.set(key, bucket)
      if (x + 1 < size) {
        edge += Math.abs(lumaAt(x, y) - lumaAt(x + 1, y))
        edgeCount += 1
      }
      if (y + 1 < size) {
        edge += Math.abs(lumaAt(x, y) - lumaAt(x, y + 1))
        edgeCount += 1
      }
    }
  }

  const mean = lumas.reduce((sum, value) => sum + value, 0) / lumas.length
  const spread = Math.sqrt(
    lumas.reduce((sum, value) => sum + (value - mean) ** 2, 0) / lumas.length,
  )
  const saturation = sats.reduce((sum, value) => sum + value, 0) / sats.length
  const colors = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .map((bucket) => hex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count))

  return {
    width: bitmap.width,
    height: bitmap.height,
    colors: uniqueColors(colors).slice(0, 4),
    luminance: mean,
    spread,
    saturation,
    edges: edgeCount ? edge / edgeCount : 0,
  }
}

function renderReading(sample: Sample): string {
  const orientation =
    sample.width > sample.height * 1.08
      ? "landscape"
      : sample.height > sample.width * 1.08
        ? "portrait"
        : "square"
  const key = sample.luminance > 0.72 ? "high-key" : sample.luminance < 0.32 ? "low-key" : "mid-key"
  const contrast =
    sample.spread > 0.22 ? "strong" : sample.spread > 0.12 ? "moderate" : "soft"
  const color =
    sample.saturation < 0.12 ? "nearly neutral" : sample.saturation < 0.28 ? "restrained" : "vivid"
  const edge =
    sample.edges < 0.035 ? "low" : sample.edges < 0.08 ? "moderate" : "high"
  const surface =
    sample.edges < 0.035
      ? "Broad flat areas dominate, rather than fine texture."
      : sample.edges > 0.08
        ? "Edges are busy, so the frame carries a lot of small detail."
        : "Edges are present without turning the frame into dense texture."
  const surfaceClause =
    sample.edges < 0.035
      ? "broad flat areas rather than fine texture"
      : sample.edges > 0.08
        ? "a lot of small edge detail"
        : "visible edges that stay short of dense texture"

  return [
    "## Summary",
    "",
    `A ${orientation} frame in ${key} values. Contrast is ${contrast} and color is ${color}, with ${surfaceClause}.`,
    "",
    "## Measured facts",
    "",
    `- Frame: ${sample.width}×${sample.height}, ${orientation}.`,
    `- Dominant colors: ${sample.colors.join(", ")}.`,
    `- Value: average luminance ${Math.round(sample.luminance * 100)}%, spread ${contrast}. The picture reads as ${key}.`,
    `- Color: mean saturation ${Math.round(sample.saturation * 100)}%, so the palette is ${color}.`,
    `- Edges: ${edge} activity. ${surface}`,
    "",
    "## What this cannot see",
    "",
    "This note is measured from pixels. It does not know which shapes are controls, type, or shadows. Mark those parts so they stay with the reading.",
  ].join("\n")
}

function uniqueColors(colors: string[]): string[] {
  const kept: string[] = []
  for (const color of colors) {
    if (kept.every((existing) => distance(existing, color) > 26)) kept.push(color)
  }
  return kept.length ? kept : colors.slice(0, 1)
}

function distance(a: string, b: string): number {
  const ar = parseInt(a.slice(1, 3), 16)
  const ag = parseInt(a.slice(3, 5), 16)
  const ab = parseInt(a.slice(5, 7), 16)
  const br = parseInt(b.slice(1, 3), 16)
  const bg = parseInt(b.slice(3, 5), 16)
  const bb = parseInt(b.slice(5, 7), 16)
  return Math.hypot(ar - br, ag - bg, ab - bb)
}

function hex(r: number, g: number, b: number): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")
  return `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase()
}
