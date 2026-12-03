import type { ImageRecord } from "./types"

/** A brand-new profile has no library items. Nothing is seeded. */
export function freshLibraryItems(): ImageRecord[] {
  return []
}

export function storageKeyFor(id: string): string {
  return `idb://tasteskills/blobs/${id}`
}

export function sourcesNeedingRead(
  images: Array<Pick<ImageRecord, "id" | "archived" | "isDuplicate" | "status" | "fusedNote">>,
): string[] {
  return images
    .filter((image) => {
      if (image.archived || image.isDuplicate || image.status === "reading") return false
      return image.status === "error" || !image.fusedNote
    })
    .map((image) => image.id)
}

export function libraryAfterOpen(stored: unknown): ImageRecord[] {
  if (!Array.isArray(stored) || stored.length === 0) return freshLibraryItems()
  return stored.map((row) => normalizeImage(row)).filter((row): row is ImageRecord => row !== null)
}

export function normalizeImage(row: unknown): ImageRecord | null {
  if (!row || typeof row !== "object") return null
  const record = row as Partial<ImageRecord> & { id?: string; name?: string }
  if (!record.id) return null
  const basename = record.basename?.trim() || record.name?.trim() || "reference"
  return {
    id: record.id,
    name: basename,
    basename,
    storageKey: record.storageKey || storageKeyFor(record.id),
    type: record.type || "image/png",
    bytes: typeof record.bytes === "number" ? record.bytes : 0,
    sha256: record.sha256 || "",
    width: record.width ?? 0,
    height: record.height ?? 0,
    isDuplicate: Boolean(record.isDuplicate),
    duplicateOf: record.duplicateOf ?? null,
    rawNotes: Array.isArray(record.rawNotes) ? record.rawNotes.filter((note) => note && note.model && note.text) : [],
    fusedNote: record.fusedNote ?? null,
    fusedAt: record.fusedAt ?? null,
    marks: Array.isArray(record.marks) ? record.marks : [],
    createdAt: record.createdAt ?? Date.now(),
    updatedAt: record.updatedAt,
    thumb: record.thumb,
    status: record.status ?? "ready",
    error: record.error,
    summary: record.summary ?? "",
    reading: record.reading || record.fusedNote || "",
    readingSource: record.readingSource ?? null,
    archived: Boolean(record.archived),
    archivedAt: record.archivedAt,
  }
}

export function duplicateTarget(
  existing: Array<Pick<ImageRecord, "id" | "sha256" | "isDuplicate" | "createdAt">>,
  sha256: string,
  selfId?: string,
): string | null {
  if (!sha256) return null
  const originals = existing
    .filter((image) => image.sha256 === sha256 && image.id !== selfId && !image.isDuplicate)
    .sort((a, b) => a.createdAt - b.createdAt)
  return originals[0]?.id ?? null
}
