import { useEffect, useState } from "react"
import { Annotator } from "./Annotator"
import { Markdown } from "../markdown"
import { combinedNote, marksInOrder } from "../combine"
import { markLabel } from "../geometry"
import { copyText } from "../download"
import type { Box, Draft, ImageRecord, VisionInfo } from "../types"

export function Detail({
  image,
  images,
  urls,
  vision,
  paused,
  onBack,
  onSelect,
  onCommit,
  onDelete,
  onGeometry,
  onReread,
  onNeedKey,
  onArchive,
  onRestore,
  onRemove,
}: {
  image: ImageRecord
  images: ImageRecord[]
  urls: Record<string, string>
  vision: VisionInfo | null
  paused: boolean
  onBack: () => void
  onSelect: (id: string) => void
  onCommit: (draft: Draft) => void
  onDelete: (id: string) => void
  onGeometry: (id: string, box: Box) => void
  onReread: () => void
  onNeedKey: () => void
  onArchive: () => void
  onRestore: () => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState<"archive" | "delete" | null>(null)
  const marks = marksInOrder(image.marks)

  useEffect(() => {
    setDraft(null)
    setConfirming(null)
    setCopied(false)
  }, [image.id])

  useEffect(() => {
    if (paused) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === "TEXTAREA" || target?.tagName === "INPUT"
      if (event.key === "Escape") {
        if (draft) {
          setDraft(null)
          return
        }
        onBack()
      }
      if ((event.key === "Backspace" || event.key === "Delete") && !typing && draft && !draft.isNew) {
        event.preventDefault()
        onDelete(draft.id)
        setDraft(null)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [draft, onBack, onDelete, paused])

  const source =
    image.readingSource === "model" ? "Generated reading" : image.reading ? "Pixel reading" : "No reading yet"

  return (
    <div className="detail">
      <div className="detail__main">
        <div className="detail__bar">
          <button className="btn" type="button" onClick={onBack}>
            All references
          </button>
          <strong>{image.name}</strong>
          <button
            className="text-btn"
            type="button"
            onClick={() => {
              if (draft?.text.trim()) onCommit(draft)
              setDraft({ id: crypto.randomUUID(), box: null, text: "", isNew: true })
            }}
          >
            Note the whole image
          </button>
        </div>
        {urls[image.id] ? (
          <Annotator
            src={urls[image.id]}
            width={image.width}
            height={image.height}
            marks={image.marks}
            draft={draft}
            onDraft={setDraft}
            onCommit={(next) => {
              onCommit(next)
              setDraft(null)
            }}
            onDelete={(id) => {
              onDelete(id)
              setDraft(null)
            }}
            onGeometry={onGeometry}
          />
        ) : null}
        <div className="strip">
          {images.map((item) => (
            <button
              className={`strip__item${item.id === image.id ? " is-active" : ""}`}
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.name}
            >
              {urls[item.id] ? <img src={urls[item.id]} alt="" /> : null}
              {item.marks.length > 0 ? <span>{item.marks.length}</span> : null}
            </button>
          ))}
        </div>
      </div>
      <aside className="side">
        <div className="side__head">
          <div>
            <p className="eyebrow">{source}</p>
            <h2>{image.readingSource === "model" ? "What the reading sees" : "A first pass from the pixels"}</h2>
          </div>
          <button
            className="btn"
            type="button"
            onClick={vision?.configured ? onReread : onNeedKey}
            disabled={image.status === "reading"}
          >
            {image.status === "reading" ? "Reading…" : image.readingSource === "model" ? "Read again" : "Generate reading"}
          </button>
        </div>
        {image.readingSource !== "model" ? (
          <p className="side__note">
            {vision?.configured
              ? "This pixel reading is standing in until the model finishes."
              : "Add a vision key to generate a description of the forms, type, and shadows."}
          </p>
        ) : (
          <p className="side__note">Your marks sit with this reading. They point at what should matter most.</p>
        )}
        {image.error ? <p className="side__error">{image.error}</p> : null}
        <div className="side__scroll">
          {image.reading ? <Markdown text={image.reading} /> : <p className="quiet">No reading yet.</p>}
          <section className="emphasis">
            <header>
              <h3>Your marks</h3>
              <button
                className="text-btn"
                type="button"
                onClick={() => {
                  void copyText(combinedNote(image)).then(() => {
                    setCopied(true)
                    window.setTimeout(() => setCopied(false), 1400)
                  })
                }}
              >
                {copied ? "Copied" : "Copy with reading"}
              </button>
            </header>
            {draft && !draft.box ? (
              <form
                className="inline-note"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!draft.text.trim()) return
                  onCommit(draft)
                  setDraft(null)
                }}
              >
                <label className="sr" htmlFor="whole-note">
                  Note for the whole image
                </label>
                <textarea
                  id="whole-note"
                  rows={3}
                  autoFocus
                  value={draft.text}
                  placeholder="The rounded shadows in this image"
                  onChange={(event) => setDraft({ ...draft, text: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation()
                      setDraft(null)
                    }
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault()
                      if (!draft.text.trim()) return
                      onCommit(draft)
                      setDraft(null)
                    }
                  }}
                />
                <div className="composer__row">
                  <button type="button" onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                  {!draft.isNew ? (
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        onDelete(draft.id)
                        setDraft(null)
                      }}
                    >
                      Remove
                    </button>
                  ) : null}
                  <button className="btn btn--primary" type="submit" disabled={!draft.text.trim()}>
                    Save
                  </button>
                </div>
              </form>
            ) : null}
            {marks.length === 0 && !(draft && !draft.box) ? (
              <p className="quiet">Nothing marked. Drag over the part the skill should notice.</p>
            ) : marks.length > 0 ? (
              <ol>
                {marks.map((mark, index) => (
                  <li key={mark.id}>
                    <button
                      type="button"
                      className={draft?.id === mark.id ? "is-active" : ""}
                      onClick={() => setDraft({ id: mark.id, box: mark.box, text: mark.text, isNew: false })}
                    >
                      <span>
                        {index + 1} · {markLabel(mark.box)}
                      </span>
                      <strong>{mark.text}</strong>
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        </div>
        <div className={`side__foot${confirming ? " is-confirm" : ""}`}>
          {image.archived ? (
            confirming === "delete" ? (
              <>
                <span>Delete this reference permanently? Export history will still name it.</span>
                <button className="btn" type="button" onClick={() => setConfirming(null)}>
                  Keep
                </button>
                <button className="btn btn--danger" type="button" onClick={onRemove}>
                  Delete
                </button>
              </>
            ) : (
              <>
                <button className="btn" type="button" onClick={onRestore}>
                  Restore to library
                </button>
                <button className="text-btn" type="button" onClick={() => setConfirming("delete")}>
                  Delete permanently
                </button>
              </>
            )
          ) : confirming === "archive" ? (
            <>
              <span>Archive this reference? It leaves future exports until you restore it.</span>
              <button className="btn" type="button" onClick={() => setConfirming(null)}>
                Keep
              </button>
              <button className="btn btn--danger" type="button" onClick={onArchive}>
                Archive
              </button>
            </>
          ) : (
            <button className="text-btn" type="button" onClick={() => setConfirming("archive")}>
              Archive reference
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}
