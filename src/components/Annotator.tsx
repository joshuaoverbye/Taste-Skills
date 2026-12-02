import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { clamp, isPin, markLabel, normalizeBox } from "../geometry"
import { marksInOrder } from "../combine"
import type { Box, Draft, Mark } from "../types"

type Point = { x: number; y: number }
type Corner = "nw" | "ne" | "sw" | "se"
type Gesture =
  | { kind: "draw"; start: Point }
  | { kind: "move"; id: string; start: Point; origin: Box }
  | { kind: "resize"; id: string; corner: Corner; origin: Box }

export function Annotator({
  src,
  width,
  height,
  marks,
  draft,
  onDraft,
  onCommit,
  onDelete,
  onGeometry,
}: {
  src: string
  width: number
  height: number
  marks: Mark[]
  draft: Draft | null
  onDraft: (draft: Draft | null) => void
  onCommit: (draft: Draft) => void
  onDelete: (id: string) => void
  onGeometry: (id: string, box: Box) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const draftRef = useRef(draft)
  const marksRef = useRef(marks)
  draftRef.current = draft
  marksRef.current = marks
  const gesture = useRef<Gesture | null>(null)
  const [fitted, setFitted] = useState({ width: 0, height: 0 })
  const [rubber, setRubber] = useState<Box | null>(null)
  const [live, setLive] = useState<{ id: string; box: Box } | null>(null)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      const maxW = Math.max(1, rect.width - 48)
      const maxH = Math.max(1, rect.height - 64)
      const scale = Math.min(maxW / width, maxH / height)
      setFitted({
        width: Math.max(1, Math.floor(width * scale)),
        height: Math.max(1, Math.floor(height * scale)),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [width, height])

  useEffect(() => {
    const node = frameRef.current?.querySelector("textarea")
    if (draft) node?.focus()
  }, [draft?.id])

  const ordered = marksInOrder(marks)
  const anchor = draft ? (draft.isNew ? draft.box : boxOf(marks, live, draft.id)) : null

  function closeOtherDraft(keepId: string | null) {
    const current = draftRef.current
    if (!current || current.id === keepId) return
    if (current.text.trim()) {
      const box = current.isNew ? current.box : (boxOf(marksRef.current, null, current.id) ?? current.box)
      onCommit({ ...current, box })
    } else {
      onDraft(null)
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest(".composer")) return
    const frame = frameRef.current
    if (!frame) return
    try {
      frame.setPointerCapture(event.pointerId)
    } catch {
      // Capture can fail for a pointer the browser is not tracking. The drag still proceeds.
    }
    const rect = frame.getBoundingClientRect()
    const point = toPoint(event, rect)
    const selected = marksRef.current.find((mark) => mark.id === draftRef.current?.id) ?? null
    const handle = hitHandle(point, selected, rect)
    if (handle && selected?.box) {
      gesture.current = { kind: "resize", id: selected.id, corner: handle, origin: live?.id === selected.id ? live.box : selected.box }
      setLive({ id: selected.id, box: selected.box })
      return
    }
    const mark = hitMark(point, marksRef.current, rect)
    if (mark?.box) {
      closeOtherDraft(mark.id)
      gesture.current = { kind: "move", id: mark.id, start: point, origin: mark.box }
      setLive({ id: mark.id, box: mark.box })
      return
    }
    closeOtherDraft(null)
    gesture.current = { kind: "draw", start: point }
    setRubber({ x: point.x, y: point.y, w: 0, h: 0 })
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const frame = frameRef.current
    const current = gesture.current
    if (!frame || !current) return
    const point = toPoint(event, frame.getBoundingClientRect())
    if (current.kind === "draw") {
      setRubber(normalizeBox(current.start, point))
      return
    }
    if (current.kind === "move") {
      setLive({ id: current.id, box: moveBox(current.origin, current.start, point) })
      return
    }
    setLive({ id: current.id, box: resizeBox(current.origin, current.corner, point) })
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const frame = frameRef.current
    const current = gesture.current
    gesture.current = null
    if (!frame || !current) return
    const rect = frame.getBoundingClientRect()
    const point = toPoint(event, rect)
    if (current.kind === "draw") {
      setRubber(null)
      onDraft({ id: crypto.randomUUID(), box: drawnBox(current.start, point, rect), text: "", isNew: true })
      return
    }
    if (current.kind === "resize") {
      onGeometry(current.id, resizeBox(current.origin, current.corner, point))
      setLive(null)
      return
    }
    const distance = Math.hypot((point.x - current.start.x) * rect.width, (point.y - current.start.y) * rect.height)
    if (distance > 4) {
      onGeometry(current.id, moveBox(current.origin, current.start, point))
      setLive(null)
      return
    }
    setLive(null)
    const mark = marksRef.current.find((item) => item.id === current.id)
    if (!mark) return
    if (draftRef.current?.id === mark.id) return
    onDraft({ id: mark.id, box: mark.box, text: mark.text, isNew: false })
  }

  return (
    <div className="stage" ref={stageRef}>
      <div
        className={`frame${draft && !draft.box ? " is-whole" : ""}`}
        ref={frameRef}
        style={{ width: fitted.width, height: fitted.height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          gesture.current = null
          setRubber(null)
          setLive(null)
        }}
      >
        <img src={src} alt="" draggable={false} />
        {ordered.map((mark, index) => {
          const box = live?.id === mark.id ? live.box : mark.box
          if (!box) return null
          const active = draft?.id === mark.id
          return (
            <div
              key={mark.id}
              className={`region${isPin(box) ? " is-pin" : ""}${active ? " is-active" : ""}`}
              style={regionStyle(box)}
            >
              <span>{index + 1}</span>
              {mark.text ? <em>{mark.text}</em> : null}
              {active && !isPin(box)
                ? (["nw", "ne", "sw", "se"] as Corner[]).map((corner) => (
                    <i key={corner} className={`handle handle--${corner}`} />
                  ))
                : null}
            </div>
          )
        })}
        {rubber && (rubber.w > 0 || rubber.h > 0) ? <div className="region is-rubber" style={regionStyle(rubber)} /> : null}
        {draft?.isNew && draft.box ? (
          <div className={`region is-active${isPin(draft.box) ? " is-pin" : ""}`} style={regionStyle(draft.box)} />
        ) : null}
        {draft && anchor ? (
          <form
            className={`composer${anchor ? "" : " composer--whole"}`}
            style={anchor ? composerStyle(anchor, fitted) : undefined}
            onPointerDown={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault()
              if (draft.text.trim()) onCommit({ ...draft, box: anchor })
            }}
          >
            <label className="sr" htmlFor="mark-text">
              {anchor ? `Note for the ${markLabel(anchor).toLowerCase()}` : "Note for the whole image"}
            </label>
            <p className="composer__where">{anchor ? markLabel(anchor) : "Whole image"}</p>
            <textarea
              id="mark-text"
              rows={2}
              value={draft.text}
              placeholder={anchor ? "These pills are nice" : "The rounded shadows in this image"}
              onChange={(event) => onDraft({ ...draft, text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation()
                  onDraft(null)
                }
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault()
                  if (draft.text.trim()) onCommit({ ...draft, box: anchor })
                }
              }}
            />
            <div className="composer__row">
              <button type="button" onClick={() => onDraft(null)}>
                Cancel
              </button>
              {!draft.isNew ? (
                <button type="button" className="danger" onClick={() => onDelete(draft.id)}>
                  Remove
                </button>
              ) : null}
              <button type="submit" className="btn btn--primary" disabled={!draft.text.trim()}>
                Save
              </button>
            </div>
          </form>
        ) : null}
      </div>
      <p className="stage__hint">Drag to mark a region. Click to pin a point.</p>
    </div>
  )
}

function boxOf(marks: Mark[], live: { id: string; box: Box } | null, id: string): Box | null {
  if (live?.id === id) return live.box
  return marks.find((mark) => mark.id === id)?.box ?? null
}

function toPoint(event: ReactPointerEvent, rect: DOMRect): Point {
  return {
    x: clamp((event.clientX - rect.left) / rect.width),
    y: clamp((event.clientY - rect.top) / rect.height),
  }
}

function hitMark(point: Point, marks: Mark[], rect: DOMRect): Mark | null {
  for (let index = marks.length - 1; index >= 0; index -= 1) {
    const mark = marks[index]
    if (!mark.box) continue
    if (isPin(mark.box)) {
      const dx = (point.x - mark.box.x) * rect.width
      const dy = (point.y - mark.box.y) * rect.height
      if (dx * dx + dy * dy <= 16 * 16) return mark
    } else if (
      point.x >= mark.box.x &&
      point.x <= mark.box.x + mark.box.w &&
      point.y >= mark.box.y &&
      point.y <= mark.box.y + mark.box.h
    ) {
      return mark
    }
  }
  return null
}

function hitHandle(point: Point, mark: Mark | null, rect: DOMRect): Corner | null {
  if (!mark?.box || isPin(mark.box)) return null
  const corners: Array<[Corner, number, number]> = [
    ["nw", mark.box.x, mark.box.y],
    ["ne", mark.box.x + mark.box.w, mark.box.y],
    ["sw", mark.box.x, mark.box.y + mark.box.h],
    ["se", mark.box.x + mark.box.w, mark.box.y + mark.box.h],
  ]
  for (const [corner, x, y] of corners) {
    const dx = (point.x - x) * rect.width
    const dy = (point.y - y) * rect.height
    if (dx * dx + dy * dy <= 14 * 14) return corner
  }
  return null
}

function moveBox(origin: Box, start: Point, point: Point): Box {
  const dx = point.x - start.x
  const dy = point.y - start.y
  if (isPin(origin)) return { x: clamp(origin.x + dx), y: clamp(origin.y + dy), w: 0, h: 0 }
  return {
    x: clamp(origin.x + dx, 0, 1 - origin.w),
    y: clamp(origin.y + dy, 0, 1 - origin.h),
    w: origin.w,
    h: origin.h,
  }
}

function resizeBox(origin: Box, corner: Corner, point: Point): Box {
  let x1 = origin.x
  let y1 = origin.y
  let x2 = origin.x + origin.w
  let y2 = origin.y + origin.h
  if (corner.includes("w")) x1 = point.x
  if (corner.includes("e")) x2 = point.x
  if (corner.includes("n")) y1 = point.y
  if (corner.includes("s")) y2 = point.y
  const box = normalizeBox({ x: x1, y: y1 }, { x: x2, y: y2 })
  const w = Math.max(box.w, 0.03)
  const h = Math.max(box.h, 0.03)
  return { x: clamp(box.x, 0, 1 - w), y: clamp(box.y, 0, 1 - h), w, h }
}

function drawnBox(start: Point, point: Point, rect: DOMRect): Box {
  const distance = Math.hypot((point.x - start.x) * rect.width, (point.y - start.y) * rect.height)
  if (distance < 8) return { x: start.x, y: start.y, w: 0, h: 0 }
  return normalizeBox(start, point)
}

function regionStyle(box: Box): CSSProperties {
  if (isPin(box)) return { left: `${box.x * 100}%`, top: `${box.y * 100}%` }
  return {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.w * 100}%`,
    height: `${box.h * 100}%`,
  }
}

function composerStyle(box: Box, frame: { width: number; height: number }): CSSProperties {
  const pin = isPin(box)
  const left = (box.x + (pin ? 0 : box.w)) * frame.width
  const below = box.y + box.h < 0.7
  const top = below ? (box.y + (pin ? 0 : box.h)) * frame.height + 12 : box.y * frame.height - 12
  return {
    left: Math.min(Math.max(8, left - (pin ? 20 : 0)), Math.max(8, frame.width - 268)),
    top,
    transform: below ? undefined : "translateY(-100%)",
  }
}
