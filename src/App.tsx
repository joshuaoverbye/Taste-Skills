import { useEffect, useRef, useState } from "react"
import { fetchTasteMarkdown, fetchTasteVersions, fetchVision, saveTasteFile } from "./api"
import { Board } from "./components/Board"
import { Detail } from "./components/Detail"
import { Settings } from "./components/Settings"
import { SkillView } from "./components/SkillView"
import { corpusMarkdown, libraryImages } from "./combine"
import { deleteImage, loadBlob, loadImages, loadVersions, putImage, putVersion } from "./db"
import { downloadText } from "./download"
import { buildSkill, refreshSource } from "./exportSkill"
import { acceptedType } from "./files"
import { sha256Hex } from "./hash"
import { duplicateTarget, sourcesNeedingRead, storageKeyFor } from "./library"
import { measureBlob } from "./measure"
import { loadSettings, saveSettings } from "./settings"
import { installCommand, LIBRARY_LIMIT } from "./taste"
import { makeThumb } from "./thumbs"
import {
  DEFAULT_SETTINGS,
  type Box,
  type Draft,
  type ImageRecord,
  type Settings as SettingsShape,
  type SkillVersion,
  type VisionInfo,
} from "./types"

const MAX_BYTES = 12 * 1024 * 1024

export function App() {
  const [images, setImages] = useState<ImageRecord[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [fullSrc, setFullSrc] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [settings, setSettings] = useState<SettingsShape>(DEFAULT_SETTINGS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [vision, setVision] = useState<VisionInfo | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [view, setView] = useState<"library" | "skill">("library")
  const [libraryMode, setLibraryMode] = useState<"active" | "archived">("active")
  const [versions, setVersions] = useState<SkillVersion[]>([])
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const [skillState, setSkillState] = useState<"writing" | "done" | "error">("writing")
  const [skillError, setSkillError] = useState<string | null>(null)
  const [progress, setProgress] = useState("Starting the export…")
  const [exporting, setExporting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const imagesRef = useRef<ImageRecord[]>([])
  const settingsRef = useRef(settings)
  const visionRef = useRef(vision)
  const fullUrls = useRef<Record<string, string>>({})
  const inputRef = useRef<HTMLInputElement>(null)
  const queueRef = useRef<string[]>([])
  const runningRef = useRef(0)
  const resumedRef = useRef(false)
  settingsRef.current = settings
  visionRef.current = vision

  useEffect(() => {
    const stored = loadSettings()
    setSettings(stored)
    let cancelled = false
    void Promise.all([loadImages(), loadVersions()])
      .then(async ([loaded, storedVersions]) => {
        if (cancelled) return
        loaded.sort((a, b) => a.createdAt - b.createdAt)
        imagesRef.current = loaded
        setImages(loaded)
        const nextThumbs: Record<string, string> = {}
        for (const image of loaded) {
          if (image.thumb) nextThumbs[image.id] = URL.createObjectURL(image.thumb)
        }
        setThumbs(nextThumbs)
        let history = storedVersions
        if (history.length === 0) history = await hydrateVersions()
        if (cancelled) return
        setVersions(history)
        setSelectedVersion(history.at(-1)?.number ?? null)
        setReady(true)
        void ensureThumbs(loaded)
      })
      .catch(() => {
        if (cancelled) return
        setReady(true)
        setNotice("Saved references could not be opened.")
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void fetchVision(settings)
      .then((info) => {
        if (cancelled) return
        applyVision(info)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        applyVision({
          configured: false,
          provider: null,
          model: null,
          source: null,
          models: [],
          error: error instanceof Error && error.message ? error.message : "The vision check failed.",
        })
      })
    return () => {
      cancelled = true
    }
  }, [settings])

  useEffect(() => {
    if (!ready || !vision || resumedRef.current) return
    resumedRef.current = true
    const stuck = imagesRef.current.filter((image) => image.status === "reading" && !image.archived)
    if (stuck.length === 0) return
    if (!vision.configured) {
      for (const image of stuck) patch(image.id, { status: "ready" })
      return
    }
    enqueue(stuck.map((image) => image.id))
  }, [ready, vision])

  useEffect(() => {
    if (!selectedId) {
      setFullSrc(null)
      return
    }
    const cached = fullUrls.current[selectedId]
    if (cached) {
      setFullSrc(cached)
      return
    }
    let cancelled = false
    void loadBlob(selectedId).then((blob) => {
      if (cancelled || !blob) return
      const url = URL.createObjectURL(blob)
      fullUrls.current[selectedId] = url
      setFullSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files")
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
    }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth -= 1
      if (depth <= 0) {
        depth = 0
        setDragging(false)
      }
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const files = event.dataTransfer?.files
      if (files?.length) void ingest(Array.from(files))
    }
    const paste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.tagName === "TEXTAREA" || target?.tagName === "INPUT" || target?.isContentEditable) return
      const files = filesFromClipboard(event.clipboardData)
      if (files.length === 0) return
      event.preventDefault()
      void ingest(files)
    }
    window.addEventListener("dragenter", enter)
    window.addEventListener("dragover", over)
    window.addEventListener("dragleave", leave)
    window.addEventListener("drop", drop)
    window.addEventListener("paste", paste)
    return () => {
      window.removeEventListener("dragenter", enter)
      window.removeEventListener("dragover", over)
      window.removeEventListener("dragleave", leave)
      window.removeEventListener("drop", drop)
      window.removeEventListener("paste", paste)
    }
  }, [])

  function patch(id: string, partial: Partial<ImageRecord>) {
    const next = imagesRef.current.map((image) => {
      if (image.id !== id) return image
      const updated = { ...image, ...partial }
      void putImage(updated)
      return updated
    })
    imagesRef.current = next
    setImages(next)
  }

  function applyVision(info: VisionInfo) {
    visionRef.current = info
    setVision(info)
    if (!info.configured) return
    const ids = sourcesNeedingRead(imagesRef.current)
    if (ids.length === 0) return
    for (const id of ids) patch(id, { status: "reading", error: undefined })
    enqueue(ids)
  }

  function enqueue(ids: string[]) {
    queueRef.current.push(...ids)
    pump()
  }

  function pump() {
    while (runningRef.current < 2 && queueRef.current.length > 0) {
      const id = queueRef.current.shift()
      if (!id) return
      runningRef.current += 1
      void readOne(id).finally(() => {
        runningRef.current -= 1
        pump()
      })
    }
  }

  async function readOne(id: string) {
    const image = imagesRef.current.find((item) => item.id === id)
    if (!image || image.isDuplicate) return
    if (!visionRef.current?.configured) {
      patch(id, {
        status: "error",
        error: visionRef.current?.error || "Export needs both vision models. Add the missing key.",
      })
      return
    }
    patch(id, { status: "reading", error: undefined })
    try {
      await refreshSource(image, {
        settings: settingsRef.current,
        onProgress: () => undefined,
        onImage: (imageId, partial) => patch(imageId, partial),
      })
    } catch (error) {
      patch(id, {
        status: "error",
        error: error instanceof Error ? error.message : "The reading failed.",
      })
    }
  }

  async function ensureThumbs(list: ImageRecord[]) {
    const missing = list.filter((image) => !image.thumb)
    let cursor = 0
    async function worker() {
      while (cursor < missing.length) {
        const image = missing[cursor]
        cursor += 1
        const blob = await loadBlob(image.id)
        if (!blob) continue
        try {
          const thumb = await makeThumb(blob)
          patch(image.id, { thumb })
          setThumbs((current) => {
            const previous = current[image.id]
            if (previous) URL.revokeObjectURL(previous)
            return { ...current, [image.id]: URL.createObjectURL(thumb) }
          })
        } catch {
          continue
        }
      }
    }
    await Promise.all([worker(), worker()])
  }

  async function ingest(files: File[]) {
    const activeCount = imagesRef.current.filter((image) => !image.archived).length
    const room = LIBRARY_LIMIT - activeCount
    if (room <= 0) {
      setNotice(`The library holds ${LIBRARY_LIMIT} references. Archive one to make room.`)
      return
    }
    const accepted: File[] = []
    let skipped = 0
    for (const file of files) {
      if (accepted.length >= room || !acceptedType(file) || file.size > MAX_BYTES) {
        skipped += 1
        continue
      }
      accepted.push(file)
    }
    if (skipped > 0) {
      setNotice(`Some files were skipped. Use PNG, JPG, WebP, or GIF under 12MB. The library holds ${LIBRARY_LIMIT}.`)
    }
    const configured = Boolean(visionRef.current?.configured)
    const blocked = visionRef.current?.error || "Export needs both vision models. Add the missing key."
    const created: ImageRecord[] = []
    for (const file of accepted) {
      try {
        const measured = await measureBlob(file)
        const thumb = await makeThumb(file)
        const id = crypto.randomUUID()
        const sha256 = await sha256Hex(file)
        const duplicateOf = duplicateTarget([...imagesRef.current, ...created], sha256)
        const basename = file.name || "reference"
        created.push({
          id,
          name: basename,
          basename,
          storageKey: storageKeyFor(id),
          type: acceptedType(file) || file.type || "image/png",
          bytes: file.size,
          sha256,
          width: measured.width,
          height: measured.height,
          isDuplicate: Boolean(duplicateOf),
          duplicateOf,
          rawNotes: [],
          fusedNote: null,
          fusedAt: null,
          createdAt: Date.now(),
          thumb,
          status: duplicateOf ? "ready" : configured ? "reading" : "error",
          error: duplicateOf || configured ? undefined : blocked,
          summary: duplicateOf ? `Duplicate of an earlier source` : measured.summary,
          reading: measured.reading,
          readingSource: "measured",
          marks: [],
          archived: false,
        })
        await putImage({ ...created[created.length - 1], blob: file })
      } catch {
        setNotice(`Could not read ${file.name}.`)
      }
    }
    if (created.length === 0) return
    const next = [...imagesRef.current, ...created]
    imagesRef.current = next
    setImages(next)
    setThumbs((current) => {
      const copy = { ...current }
      for (const image of created) {
        if (image.thumb) copy[image.id] = URL.createObjectURL(image.thumb)
      }
      return copy
    })
    setLibraryMode("active")
    setView("library")
    setNotice(
      created.length === 1
        ? `Added ${created[0].name} to the library.`
        : `Added ${created.length} references to the library.`,
    )
    if (configured) enqueue(created.filter((image) => !image.isDuplicate).map((image) => image.id))
  }

  function commitMark(draft: Draft) {
    if (!selectedId) return
    const image = imagesRef.current.find((item) => item.id === selectedId)
    if (!image) return
    const text = draft.text.trim()
    if (!text) return
    const marks = draft.isNew
      ? [...image.marks, { id: draft.id, box: draft.box, text, createdAt: Date.now() }]
      : image.marks.map((mark) => (mark.id === draft.id ? { ...mark, box: draft.box, text } : mark))
    patch(selectedId, { marks, fusedNote: null, fusedAt: null })
    if (visionRef.current?.configured) enqueue([selectedId])
  }

  function deleteMark(id: string) {
    if (!selectedId) return
    const image = imagesRef.current.find((item) => item.id === selectedId)
    if (!image) return
    patch(selectedId, { marks: image.marks.filter((mark) => mark.id !== id), fusedNote: null, fusedAt: null })
    if (visionRef.current?.configured) enqueue([selectedId])
  }

  function moveMark(id: string, box: Box) {
    if (!selectedId) return
    const image = imagesRef.current.find((item) => item.id === selectedId)
    if (!image) return
    patch(selectedId, {
      marks: image.marks.map((mark) => (mark.id === id ? { ...mark, box } : mark)),
    })
  }

  function archiveImage(id: string) {
    patch(id, { archived: true, archivedAt: Date.now() })
    setSelectedId(null)
    setNotice("Archived. It stays saved and leaves the next export until you restore it.")
  }

  function restoreImage(id: string) {
    const activeCount = imagesRef.current.filter((image) => !image.archived).length
    if (activeCount >= LIBRARY_LIMIT) {
      setNotice(`The library holds ${LIBRARY_LIMIT} references. Archive another before restoring this one.`)
      return
    }
    patch(id, { archived: false, archivedAt: undefined })
    setSelectedId(null)
    setLibraryMode("active")
    setNotice("Restored to the library.")
  }

  function removeImage(id: string) {
    imagesRef.current = imagesRef.current.filter((image) => image.id !== id)
    setImages(imagesRef.current)
    setThumbs((current) => {
      const url = current[id]
      if (url) URL.revokeObjectURL(url)
      const copy = { ...current }
      delete copy[id]
      return copy
    })
    const full = fullUrls.current[id]
    if (full) {
      URL.revokeObjectURL(full)
      delete fullUrls.current[id]
    }
    void deleteImage(id)
    setSelectedId(null)
  }

  function readAll() {
    if (!visionRef.current?.configured) {
      setNotice(visionRef.current?.error || "Export needs both vision models. Add the missing key.")
      setSettingsOpen(true)
      return
    }
    const ids = libraryImages(imagesRef.current)
      .filter((image) => !image.isDuplicate && !image.fusedNote)
      .map((image) => image.id)
    if (ids.length === 0) return
    for (const id of ids) patch(id, { status: "reading", error: undefined })
    enqueue(ids)
  }

  async function onExport() {
    const active = libraryImages(imagesRef.current)
    if (active.length === 0 || exporting) {
      if (active.length === 0) setNotice("Add your own source before exporting. The library starts empty.")
      return
    }
    setView("skill")
    setExporting(true)
    setSkillState("writing")
    setSkillError(null)
    setProgress("Starting the export…")
    try {
      const result = await buildSkill({
        images: imagesRef.current,
        settings: settingsRef.current,
        configured: Boolean(visionRef.current?.configured),
        blockedReason: visionRef.current?.error,
        onProgress: (item) => setProgress(item.label),
        onImage: (id, partial) => patch(id, partial),
      })
      const existing = await loadVersions()
      const number = (existing.at(-1)?.number ?? 0) + 1
      const previous = existing.at(-1)
      const refs = active.map((image) => ({ id: image.id, name: image.name }))
      const previousIds = new Set((previous?.images ?? []).map((image) => image.id))
      const currentIds = new Set(refs.map((image) => image.id))
      const version: SkillVersion = {
        number,
        createdAt: Date.now(),
        imageCount: refs.length,
        images: refs,
        added: refs.filter((image) => !previousIds.has(image.id)),
        removed: (previous?.images ?? []).filter((image) => !currentIds.has(image.id)),
        markdown: result.markdown,
        source: result.source,
      }
      await putVersion(version)
      setVersions([...existing, version])
      setSelectedVersion(number)
      setSkillState("done")
      try {
        const saved = await saveTasteFile(version)
        if (!saved.saved) {
          setNotice(`Version ${number} is saved in this browser. ${saved.reason ?? "The repo file was not updated."}`)
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "The repo file was not updated."
        setNotice(`Version ${number} is saved in this browser. ${message}`)
      }
    } catch (error) {
      setSkillState("error")
      setSkillError(error instanceof Error ? error.message : "The skill could not be exported.")
    } finally {
      setExporting(false)
    }
  }

  function openHistory() {
    if (versions.length === 0) return
    setView("skill")
    setSkillState("done")
    setSelectedVersion((current) => current ?? versions[versions.length - 1].number)
  }

  const active = images.filter((image) => !image.archived)
  const archived = images.filter((image) => image.archived)
  const shown = libraryMode === "archived" ? archived : active
  const selected = images.find((image) => image.id === selectedId) ?? null
  const strip = selected?.archived ? archived : active
  const detailUrls = { ...thumbs }
  if (selected && fullSrc) detailUrls[selected.id] = fullSrc
  const needsModel = active.some((image) => !image.isDuplicate && !image.fusedNote)

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <div>
            <strong>TasteSkills</strong>
            <em>Living source library</em>
          </div>
        </div>
        <p className="top__count">{ready ? `${active.length} sources` : "Opening the library…"}</p>
        <div className="top__actions">
          <button className="btn" type="button" onClick={() => setSettingsOpen(true)}>
            {vision?.configured ? `Vision · ${vision.provider}` : "Add vision key"}
          </button>
          {versions.length > 0 ? (
            <button className="btn" type="button" onClick={openHistory}>
              Versions
            </button>
          ) : null}
          <button
            className="btn btn--primary"
            type="button"
            disabled={exporting || active.length === 0}
            onClick={() => void onExport()}
          >
            {exporting ? "Exporting…" : "Export Skill"}
          </button>
        </div>
      </header>
      {vision?.error && !notice ? (
        <div className="banner">
          <span>{vision.error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="banner">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {!ready ? <p className="booting">Opening the library…</p> : null}
      {ready && view === "skill" ? (
        <SkillView
          state={skillState}
          progress={progress}
          error={skillError}
          versions={versions}
          selected={selectedVersion}
          urls={thumbs}
          install={installCommand(window.location.origin)}
          onSelect={setSelectedVersion}
          onBack={() => setView("library")}
          onRetry={() => void onExport()}
        />
      ) : null}
      {ready && view === "library" && selected ? (
        <Detail
          image={selected}
          images={strip}
          urls={detailUrls}
          vision={vision}
          paused={settingsOpen}
          onBack={() => setSelectedId(null)}
          onSelect={setSelectedId}
          onCommit={commitMark}
          onDelete={deleteMark}
          onGeometry={moveMark}
          onReread={() => {
            if (!visionRef.current?.configured) {
              setSettingsOpen(true)
              return
            }
            patch(selected.id, { status: "reading", error: undefined })
            enqueue([selected.id])
          }}
          onNeedKey={() => setSettingsOpen(true)}
          onArchive={() => archiveImage(selected.id)}
          onRestore={() => restoreImage(selected.id)}
          onRemove={() => removeImage(selected.id)}
        />
      ) : null}
      {ready && view === "library" && !selected ? (
        <Board
          images={shown}
          urls={thumbs}
          archived={libraryMode === "archived"}
          archivedCount={archived.length}
          needsModel={needsModel}
          onOpen={setSelectedId}
          onBrowse={() => inputRef.current?.click()}
          onReadAll={readAll}
          onDownload={() => downloadText("tasteskills-notes.md", corpusMarkdown(images))}
          onShowArchived={() => setLibraryMode("archived")}
          onShowActive={() => setLibraryMode("active")}
          onRestore={restoreImage}
        />
      ) : null}
      <input
        ref={inputRef}
        className="sr"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        onChange={(event) => {
          const list = event.target.files
          if (list?.length) void ingest(Array.from(list))
          event.target.value = ""
        }}
      />
      {dragging ? (
        <div className="dropveil">
          <div>
            <strong>Add your own sources</strong>
            <span>They stay in the library. Nothing is seeded, and nothing already here is replaced.</span>
          </div>
        </div>
      ) : null}
      {settingsOpen ? (
        <Settings
          value={settings}
          vision={vision}
          onClose={() => setSettingsOpen(false)}
          onSave={async (next) => {
            setNotice(null)
            setSettings(next)
            saveSettings(next)
            settingsRef.current = next
            try {
              const info = await fetchVision(next)
              applyVision(info)
              return info
            } catch (error) {
              const info: VisionInfo = {
                configured: false,
                provider: null,
                model: null,
                source: null,
                models: [],
                error: error instanceof Error && error.message ? error.message : "The vision check failed.",
              }
              applyVision(info)
              return info
            }
          }}
        />
      ) : null}
    </div>
  )
}

async function hydrateVersions(): Promise<SkillVersion[]> {
  try {
    const remote = await fetchTasteVersions()
    const full: SkillVersion[] = []
    for (const entry of remote) {
      const markdown = await fetchTasteMarkdown(entry.number)
      if (!markdown) continue
      const version: SkillVersion = { ...entry, markdown }
      await putVersion(version)
      full.push(version)
    }
    return full.sort((a, b) => a.number - b.number)
  } catch {
    return []
  }
}

function filesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return []
  const direct = Array.from(data.files)
  if (direct.length > 0) return direct
  const files: File[] = []
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file") continue
    const file = item.getAsFile()
    if (file) files.push(file)
  }
  return files
}
