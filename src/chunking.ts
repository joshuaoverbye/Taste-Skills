export type NoteRef = {
  id: string
  createdAt: number
  file: string
  text: string
}

export type NoteChunk = {
  id: string
  key: string
  notes: NoteRef[]
}

export type RuleDraft = {
  id: string
  files: string[]
  text: string
}

export function chunkSynthesizedNotes(notes: NoteRef[], chunkSize = 10): NoteChunk[] {
  const sorted = [...notes].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  const size = Math.max(1, chunkSize)
  const chunks: NoteChunk[] = []
  for (let index = 0; index < sorted.length; index += size) {
    const group = sorted.slice(index, index + size)
    const number = String(chunks.length + 1).padStart(2, "0")
    chunks.push({
      id: `chunk_${number}`,
      key: group.map((note) => `${note.id}:${textKey(note.text)}`).join("|"),
      notes: group,
    })
  }
  return chunks
}

export function chunkRuleResults(results: RuleDraft[], fanIn = 6): RuleDraft[][] {
  const sorted = [...results].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  const size = Math.max(2, fanIn)
  const groups: RuleDraft[][] = []
  for (let index = 0; index < sorted.length; index += size) groups.push(sorted.slice(index, index + size))
  return groups
}

export function textKey(text: string): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}
