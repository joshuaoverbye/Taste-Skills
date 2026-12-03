import { markSentence } from "./geometry"
import type { ImageRecord, Mark } from "./types"

export function summaryFromReading(reading: string): string {
  const lines = reading.split("\n").map((line) => line.trim())
  let inSummary = false
  const parts: string[] = []
  for (const line of lines) {
    if (/^#{1,3}\s+summary\b/i.test(line)) {
      inSummary = true
      continue
    }
    if (inSummary && /^#{1,3}\s+/.test(line)) break
    if (inSummary) {
      if (line && !line.startsWith("-")) parts.push(line.replace(/\*\*/g, ""))
      continue
    }
  }
  if (parts.length === 0) {
    const first = lines.find((line) => line && !line.startsWith("#") && !line.startsWith("-"))
    if (first) parts.push(first.replace(/\*\*/g, ""))
  }
  const text = parts.join(" ").replace(/\s+/g, " ").trim()
  if (text.length <= 180) return text
  return `${text.slice(0, 177).replace(/\s+\S*$/, "")}…`
}

export function marksInOrder(marks: Mark[]): Mark[] {
  return [...marks].sort((a, b) => a.createdAt - b.createdAt)
}

export function combinedNote(image: ImageRecord): string {
  const marks = marksInOrder(image.marks).filter((mark) => mark.text.trim())
  const lines = [
    `# ${image.name}`,
    "",
    image.reading.trim() || "_No reading yet._",
    "",
    "## Author emphasis",
    "",
    "These notes were added on the reference. They are context for the reading above, and they point at the parts that should matter most. They do not replace the reading.",
    "",
  ]
  if (marks.length === 0) {
    lines.push("_Nothing marked on this image._")
  } else {
    marks.forEach((mark, index) => {
      lines.push(`${index + 1}. ${markSentence(mark.box)}: ${mark.text.trim()}`)
    })
  }
  return lines.join("\n")
}

export function libraryImages(images: ImageRecord[]): ImageRecord[] {
  return images.filter((image) => !image.archived).sort((a, b) => a.createdAt - b.createdAt)
}

export function corpusMarkdown(images: ImageRecord[]): string {
  const library = libraryImages(images)
  const body = library.map((image) => combinedNote(image)).join("\n\n---\n\n")
  return `# Taste reference library\n\nEach note is a generated reading plus the marks added on that image. The marks are context. They say which parts of the reading should matter most. Notes accumulate: a new image is merged in, and earlier notes stay.\n\n---\n\n${body}\n`
}
