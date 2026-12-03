import { libraryAfterOpen, normalizeImage } from "./library"
import type { ImageRecord, RuleChunkCache, SkillVersion } from "./types"

const DB_NAME = "tasteskills"
const LEGACY_DB = "marked"
const IMAGES = "images"
const BLOBS = "blobs"
const VERSIONS = "versions"
const PIPELINE = "pipeline"

let opening: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES, { keyPath: "id" })
      if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS, { keyPath: "id" })
      if (!db.objectStoreNames.contains(VERSIONS)) db.createObjectStore(VERSIONS, { keyPath: "number" })
      if (!db.objectStoreNames.contains(PIPELINE)) db.createObjectStore(PIPELINE, { keyPath: "id" })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      resolve(db)
    }
    request.onerror = () => {
      opening = null
      reject(request.error)
    }
  })
  return opening
}

function requestOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function useStore<T>(
  db: IDBDatabase,
  name: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return requestOf(run(db.transaction(name, mode).objectStore(name)))
}

async function legacyExists(): Promise<boolean> {
  if (typeof indexedDB.databases !== "function") return false
  const list = await indexedDB.databases()
  return list.some((entry) => entry.name === LEGACY_DB)
}

function openLegacy(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function migrateLegacy(db: IDBDatabase): Promise<number> {
  if (!(await legacyExists())) return 0
  const legacy = await openLegacy()
  try {
    if (!legacy.objectStoreNames.contains(IMAGES)) return 0
    const rows = await useStore<ImageRecord[]>(legacy, IMAGES, "readonly", (store) => store.getAll())
    let copied = 0
    for (const row of rows) {
      if (!row?.id) continue
      const { blob, ...rest } = row
      const image = normalizeImage({ ...rest, bytes: rest.bytes || blob?.size || 0 })
      if (!image) continue
      await useStore(db, IMAGES, "readwrite", (store) => store.put({ ...image, archived: Boolean(image.archived) }))
      if (blob) await useStore(db, BLOBS, "readwrite", (store) => store.put({ id: row.id, blob }))
      copied += 1
    }
    return copied
  } finally {
    legacy.close()
  }
}

export async function loadImages(): Promise<ImageRecord[]> {
  const db = await openDb()
  let rows = await useStore<ImageRecord[]>(db, IMAGES, "readonly", (store) => store.getAll())
  if (rows.length === 0) {
    const copied = await migrateLegacy(db)
    if (copied > 0) rows = await useStore<ImageRecord[]>(db, IMAGES, "readonly", (store) => store.getAll())
  }
  return libraryAfterOpen(rows.map((row) => {
    const { blob: _blob, ...image } = row as ImageRecord & { blob?: Blob }
    return image
  }))
}

export async function loadRuleChunks(): Promise<RuleChunkCache[]> {
  const db = await openDb()
  const row = await useStore<{ id: string; chunks?: RuleChunkCache[] } | undefined>(
    db,
    PIPELINE,
    "readonly",
    (store) => store.get("rule-chunks"),
  )
  return row?.chunks ?? []
}

export async function saveRuleChunks(chunks: RuleChunkCache[]): Promise<void> {
  const db = await openDb()
  await useStore(db, PIPELINE, "readwrite", (store) => store.put({ id: "rule-chunks", chunks }))
}

export async function loadBlob(id: string): Promise<Blob | null> {
  const db = await openDb()
  const row = await useStore<{ id: string; blob: Blob } | undefined>(db, BLOBS, "readonly", (store) => store.get(id))
  return row?.blob ?? null
}

export async function putImage(image: ImageRecord): Promise<void> {
  const db = await openDb()
  const { blob, ...stored } = image
  await useStore(db, IMAGES, "readwrite", (store) => store.put(stored))
  if (blob) await useStore(db, BLOBS, "readwrite", (store) => store.put({ id: image.id, blob }))
}

export async function deleteImage(id: string): Promise<void> {
  const db = await openDb()
  await useStore(db, IMAGES, "readwrite", (store) => store.delete(id))
  await useStore(db, BLOBS, "readwrite", (store) => store.delete(id))
}

export async function loadVersions(): Promise<SkillVersion[]> {
  const db = await openDb()
  const rows = await useStore<SkillVersion[]>(db, VERSIONS, "readonly", (store) => store.getAll())
  return rows.sort((a, b) => a.number - b.number)
}

export async function putVersion(version: SkillVersion): Promise<void> {
  const db = await openDb()
  await useStore(db, VERSIONS, "readwrite", (store) => store.put(version))
}
