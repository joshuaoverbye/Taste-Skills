import { useEffect, useRef, useState } from "react"
import { describeImage, fetchVision, imagePayload, writeSkill } from "./api"
import { Board } from "./components/Board"
import { Detail } from "./components/Detail"
import { Settings } from "./components/Settings"
import { SkillView } from "./components/SkillView"
import { corpusMarkdown, summaryFromReading } from "./combine"
import { deleteImage, loadImages, putImage } from "./db"
import { downloadText } from "./download"
import { acceptedType } from "./files"
import { measureBlob } from "./measure"
import { loadSettings, saveSettings } from "./settings"
import {
  clearStoredProjectSkill,
  resolveProjectSkill,
  saveProjectSkill,
  type ProjectSkillSource,
} from "./skills/projectSkill"
import { DEFAULT_SETTINGS, type Box, type Draft, type ImageRecord, type Settings as SettingsShape, type VisionInfo } from "./types"

const SAMPLE_FILES = ["pills.png", "shadows.png", "type.png"]
const MAX_IMAGES = 24
const MAX_BYTES = 12 * 1024 * 1024

export function App() {
  const [images, setImages] = useState<ImageRecord[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [ready, setReady] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [settings, setSettings] = useState<SettingsShape>(DEFAULT_SETTINGS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [vision, setVision] = useState<VisionInfo | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [view, setView] = useState<"board" | "skill">("board")
  const [skill, setSkill] = useState<string | null>(null)
  const [skillSource, setSkillSource] = useState<ProjectSkillSource | "fresh" | null>(null)
  const [skillState, setSkillState] = useState<"loading" | "writing" | "ready" | "error">("loading")
  const [skillError, setSkillError] = useState<string | null>(null)
  const [hasProjectSkill, setHasProjectSkill] = useState(false)
  const [dragging, setDragging] = useState(false)
  const imagesRef = useRef<ImageRecord[]>([])
  const settingsRef = useRef(settings)
  const visionRef = useRef(vision)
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
    void loadImages()
      .then((loaded) => {
        if (cancelled) return
        loaded.sort((a, b) => a.createdAt - b.createdAt)
        imagesRef.current = loaded
        setImages(loaded)
        const nextUrls: Record<string, string> = {}
        for (const image of loaded) nextUrls[image.id] = URL.createObjectURL(image.blob)
        setUrls(nextUrls)
        setReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setReady(true)
        setNotice("Saved references could not be opened.")
      })
    void resolveProjectSkill().then((project) => {
      if (!cancelled) setHasProjectSkill(Boolean(project?.text))
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void fetchVision(settings)
      .then((info) => {
        if (!cancelled) setVision(info)
      })
      .catch(() => {
        if (!cancelled) setVision({ configured: false, provider: null, model: null, source: null })
      })
    return () => {
      cancelled = true
    }
  }, [settings])

  useEffect(() => {
    if (!ready || !vision || resumedRef.current) return
    resumedRef.current = true
    const stuck = imagesRef.current.filter((image) => image.status === "reading")
    if (stuck.length === 0) return
    if (!vision.configured) {
      for (const image of stuck) patch(image.id, { status: "ready" })
      return
    }
    enqueue(stuck.map((image) => image.id))
  }, [ready, vision])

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
    window.addEventListener("dragenter", enter)
    window.addEventListener("dragover", over)
    window.addEventListener("dragleave", leave)
    window.addEventListener("drop", drop)
    return () => {
      window.removeEventListener("dragenter", enter)
      window.removeEventListener("dragover", over)
      window.removeEventListener("dragleave", leave)
      window.removeEventListener("drop", drop)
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
    if (!image) return
    patch(id, { status: "reading", error: undefined })
    try {
      const payload = await imagePayload(image.blob)
      const reading = await describeImage(settingsRef.current, {
        name: image.name,
        width: image.width,
        height: image.height,
        ...payload,
      })
      patch(id, {
        status: "ready",
        reading,
        summary: summaryFromReading(reading),
        readingSource: "model",
        error: undefined,
      })
    } catch (error) {
      patch(id, {
        status: "ready",
        error: error instanceof Error ? error.message : "The reading failed.",
      })
    }
  }

  async function ingest(files: File[]) {
    const room = MAX_IMAGES - imagesRef.current.length
    if (room <= 0) {
      setNotice("Twenty-four references is the limit for one set.")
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
      setNotice("Some files were skipped. Use PNG, JPG, WebP, or GIF under 12MB, up to 24 images.")
    }
    const configured = Boolean(visionRef.current?.configured)
    const created: ImageRecord[] = []
    for (const file of accepted) {
      try {
        const measured = await measureBlob(file)
        created.push({
          id: crypto.randomUUID(),
          name: file.name,
          type: acceptedType(file) || file.type || "image/png",
          width: measured.width,
          height: measured.height,
          createdAt: Date.now(),
          blob: file,
          status: configured ? "reading" : "ready",
          summary: measured.summary,
          reading: measured.reading,
          readingSource: "measured",
          marks: [],
        })
      } catch {
        setNotice(`Could not read ${file.name}.`)
      }
    }
    if (created.length === 0) return
    const next = [...imagesRef.current, ...created]
    imagesRef.current = next
    setImages(next)
    setUrls((current) => {
      const copy = { ...current }
      for (const image of created) copy[image.id] = URL.createObjectURL(image.blob)
      return copy
    })
    await Promise.all(created.map((image) => putImage(image)))
    if (configured) enqueue(created.map((image) => image.id))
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
    patch(selectedId, { marks })
  }

  function deleteMark(id: string) {
    if (!selectedId) return
    const image = imagesRef.current.find((item) => item.id === selectedId)
    if (!image) return
    patch(selectedId, { marks: image.marks.filter((mark) => mark.id !== id) })
  }

  function moveMark(id: string, box: Box) {
    if (!selectedId) return
    const image = imagesRef.current.find((item) => item.id === selectedId)
    if (!image) return
    patch(selectedId, {
      marks: image.marks.map((mark) => (mark.id === id ? { ...mark, box } : mark)),
    })
  }

  function removeImage(id: string) {
    imagesRef.current = imagesRef.current.filter((image) => image.id !== id)
    setImages(imagesRef.current)
    setUrls((current) => {
      const url = current[id]
      if (url) URL.revokeObjectURL(url)
      const copy = { ...current }
      delete copy[id]
      return copy
    })
    void deleteImage(id)
    setSelectedId(null)
  }

  function readAll() {
    if (!visionRef.current?.configured) {
      setSettingsOpen(true)
      return
    }
    const ids = imagesRef.current.filter((image) => image.readingSource !== "model").map((image) => image.id)
    if (ids.length === 0) return
    for (const id of ids) patch(id, { status: "reading", error: undefined })
    enqueue(ids)
  }

  async function openProjectSkill() {
    setSelectedId(null)
    setView("skill")
    setSkillState("loading")
    setSkill(null)
    setSkillSource(null)
    setSkillError(null)
    try {
      const project = await resolveProjectSkill()
      if (!project) {
        setHasProjectSkill(false)
        setSkillState("error")
        setSkillError(
          "No Project skill found. Write one from your marks, upload a SKILL.md, or add public/skills/project/SKILL.md.",
        )
        return
      }
      setSkill(project.text)
      setSkillSource(project.source)
      setSkillState("ready")
      setHasProjectSkill(true)
    } catch (error) {
      setSkillState("error")
      setSkillError(error instanceof Error ? error.message : "The Project skill could not be opened.")
    }
  }

  function applyProjectSkill(text: string, source: ProjectSkillSource | "fresh") {
    const saved = source === "bundled" ? { text: text.trim(), source: "bundled" as const, updatedAt: null } : saveProjectSkill(text)
    setSkill(saved.text)
    setSkillSource(source === "fresh" ? "fresh" : saved.source)
    setSkillState("ready")
    setSkillError(null)
    setHasProjectSkill(true)
  }

  async function onWriteSkill() {
    if (imagesRef.current.length === 0) return
    if (!visionRef.current?.configured) {
      setSettingsOpen(true)
      setNotice("A vision key writes the skill. The notes can still be downloaded.")
      return
    }
    setSelectedId(null)
    setView("skill")
    setSkillState("writing")
    setSkill(null)
    setSkillSource(null)
    setSkillError(null)
    try {
      const text = await writeSkill(settingsRef.current, corpusMarkdown(imagesRef.current), "marked")
      applyProjectSkill(text, "fresh")
    } catch (error) {
      setSkillState("error")
      setSkillError(error instanceof Error ? error.message : "The skill could not be written.")
    }
  }

  async function loadSamples() {
    const present = new Set(imagesRef.current.map((image) => image.name))
    const files = (
      await Promise.all(
        SAMPLE_FILES.filter((name) => !present.has(name)).map(async (name) => {
          const response = await fetch(`/samples/${name}`)
          if (!response.ok) throw new Error("missing sample")
          return new File([await response.blob()], name, { type: "image/png" })
        }),
      )
    ).filter(Boolean)
    if (files.length === 0) {
      setNotice("The sample references are already in the set.")
      return
    }
    await ingest(files)
  }

  const selected = images.find((image) => image.id === selectedId) ?? null
  const needsModel = images.some((image) => image.readingSource !== "model")

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <div>
            <strong>Marked</strong>
            <em>Readings, with the parts you mean</em>
          </div>
        </div>
        <div className="top__actions">
          <button className="btn" type="button" onClick={() => setSettingsOpen(true)}>
            {vision?.configured ? `Vision · ${vision.provider}` : "Add vision key"}
          </button>
          {images.length > 0 && needsModel ? (
            <button className="btn" type="button" onClick={readAll}>
              Read all
            </button>
          ) : null}
          <button
            className="btn"
            type="button"
            disabled={images.length === 0}
            onClick={() => downloadText("marked-notes.md", corpusMarkdown(images))}
          >
            Download notes
          </button>
          <button className="btn" type="button" disabled={images.length === 0} onClick={() => void onWriteSkill()}>
            Write skill
          </button>
          <button
            className="btn btn--primary"
            type="button"
            onClick={() => void openProjectSkill()}
            title={hasProjectSkill ? "Open the Project skill" : "Open or upload the Project skill"}
          >
            Skill
          </button>
        </div>
      </header>
      {notice ? (
        <div className="banner">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {!ready ? <p className="booting">Opening saved references…</p> : null}
      {ready && view === "skill" ? (
        <SkillView
          state={skillState}
          skill={skill}
          source={skillSource}
          error={skillError}
          onBack={() => setView("board")}
          onRetry={() => {
            if (imagesRef.current.length > 0 && visionRef.current?.configured) void onWriteSkill()
            else void openProjectSkill()
          }}
          onReplace={(text) => applyProjectSkill(text, "browser")}
          onClearBrowser={
            skillSource === "browser" || skillSource === "fresh"
              ? () => {
                  clearStoredProjectSkill()
                  void openProjectSkill()
                }
              : null
          }
        />
      ) : null}
      {ready && view === "board" && selected ? (
        <Detail
          image={selected}
          images={images}
          urls={urls}
          vision={vision}
          paused={settingsOpen}
          onBack={() => setSelectedId(null)}
          onSelect={setSelectedId}
          onCommit={commitMark}
          onDelete={deleteMark}
          onGeometry={moveMark}
          onReread={() => {
            patch(selected.id, { status: "reading", error: undefined })
            enqueue([selected.id])
          }}
          onNeedKey={() => setSettingsOpen(true)}
          onRemove={() => removeImage(selected.id)}
        />
      ) : null}
      {ready && view === "board" && !selected ? (
        <Board
          images={images}
          urls={urls}
          onOpen={setSelectedId}
          onBrowse={() => inputRef.current?.click()}
          onSamples={() => void loadSamples()}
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
            <strong>Drop references</strong>
            <span>They’ll be read, then you can mark what matters.</span>
          </div>
        </div>
      ) : null}
      {settingsOpen ? (
        <Settings
          value={settings}
          vision={vision}
          onClose={() => setSettingsOpen(false)}
          onSave={(next) => {
            setSettings(next)
            saveSettings(next)
            setSettingsOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}
