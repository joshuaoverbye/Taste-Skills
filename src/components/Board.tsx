import type { ImageRecord } from "../types"

export function Board({
  images,
  urls,
  onOpen,
  onBrowse,
  onSamples,
}: {
  images: ImageRecord[]
  urls: Record<string, string>
  onOpen: (id: string) => void
  onBrowse: () => void
  onSamples: () => void
}) {
  if (images.length === 0) {
    return (
      <section className="empty">
        <div className="empty__card">
          <p className="eyebrow">References</p>
          <h2>Drop a set of images.</h2>
          <p>
            Each one gets a visual reading. Open it, then mark the part that should matter — a pill, a
            shadow, a kind of corner. The note stays with the reading.
          </p>
          <div className="empty__actions">
            <button className="btn btn--primary" onClick={onBrowse} type="button">
              Choose images
            </button>
            <button className="btn" onClick={onSamples} type="button">
              Try samples
            </button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="board">
      <div className="grid">
        {images.map((image) => (
          <button className="tile" key={image.id} type="button" onClick={() => onOpen(image.id)}>
            {urls[image.id] ? <img src={urls[image.id]} alt="" /> : null}
            {image.status === "reading" ? <span className="tile__bar" /> : null}
            {image.marks.length > 0 ? (
              <span className="tile__count">
                {image.marks.length} {image.marks.length === 1 ? "mark" : "marks"}
              </span>
            ) : null}
            <span className="tile__shade">
              <strong>{image.name}</strong>
              <em>{image.status === "reading" ? "Reading the image…" : image.summary || "No reading yet"}</em>
            </span>
          </button>
        ))}
        <button className="tile tile--add" type="button" onClick={onBrowse}>
          <span>Add images</span>
        </button>
      </div>
    </section>
  )
}
