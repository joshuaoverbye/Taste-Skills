import { useEffect } from "react"
import type { VisionInfo } from "../types"

export function HowItWorks({
  vision,
  needsModel,
  hasImages,
  onClose,
  onVision,
  onReadAll,
  onDownloadNotes,
}: {
  vision: VisionInfo | null
  needsModel: boolean
  hasImages: boolean
  onClose: () => void
  onVision: () => void
  onReadAll: () => void
  onDownloadNotes: () => void
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div className="dialog" role="presentation" onMouseDown={onClose}>
      <div
        className="sheet sheet--wide"
        role="dialog"
        aria-labelledby="how-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="eyebrow">Marked</p>
        <h2 id="how-title">How it works</h2>
        <ol className="how__steps">
          <li>
            <strong>Drop references.</strong> Each image gets a visual reading and stays in this browser.
          </li>
          <li>
            <strong>Mark what matters.</strong> Open a frame, drag over a control or corner, and leave a short note.
          </li>
          <li>
            <strong>Export skill.</strong> Turn those readings and marks into a <code>SKILL.md</code> for Claude or Cursor.
          </li>
        </ol>
        <p className="sheet__lead">
          The Project skill on staging is built from your marked notes. Export copies that file — it does not invent
          design rules beyond what you marked.
        </p>
        <div className="how__tools">
          <button className="btn" type="button" onClick={onVision}>
            {vision?.configured ? `Vision · ${vision.provider}` : "Add vision key"}
          </button>
          {hasImages && needsModel ? (
            <button className="btn" type="button" onClick={onReadAll}>
              Read all
            </button>
          ) : null}
          <button className="btn" type="button" disabled={!hasImages} onClick={onDownloadNotes}>
            Download notes
          </button>
        </div>
        <div className="sheet__actions">
          <button className="btn btn--primary" type="button" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}
