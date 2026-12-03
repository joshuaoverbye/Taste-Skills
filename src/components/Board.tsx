import type { ImageRecord } from "../types"

export function Board({
  images,
  urls,
  archived,
  archivedCount,
  needsModel,
  onOpen,
  onBrowse,
  onReadAll,
  onDownload,
  onShowArchived,
  onShowActive,
  onRestore,
}: {
  images: ImageRecord[]
  urls: Record<string, string>
  archived: boolean
  archivedCount: number
  needsModel: boolean
  onOpen: (id: string) => void
  onBrowse: () => void
  onReadAll: () => void
  onDownload: () => void
  onShowArchived: () => void
  onShowActive: () => void
  onRestore: (id: string) => void
}) {
  return (
    <section className="board">
      {images.length === 0 && !archived ? (
        <div className="board__intro">
          <p className="eyebrow">Library</p>
          <h1>Your source library is empty.</h1>
          <p>
            This grid is your living source library. Add your own images — drop them, paste them, or use
            the tile. They stay here, and each export distills the whole library into taste rules. Nothing
            is added for you.
          </p>
        </div>
      ) : (
        <div className="board__bar">
          <p>
            {archived
              ? "Archived sources stay saved and stay out of the next export until you restore them."
              : "This grid is your living source library. It grows as you add images. Export Skill distills all of them."}
          </p>
          <div>
            {archived ? (
              <button className="btn" type="button" onClick={onShowActive}>
                Back to library
              </button>
            ) : (
              <>
                {needsModel ? (
                  <button className="btn" type="button" onClick={onReadAll}>
                    Read all
                  </button>
                ) : null}
                <button className="btn" type="button" onClick={onDownload}>
                  Download notes
                </button>
                {archivedCount > 0 ? (
                  <button className="btn" type="button" onClick={onShowArchived}>
                    Archived · {archivedCount}
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
      {archived && images.length === 0 ? <p className="quiet board__empty">Nothing is archived.</p> : null}
      <div className="grid">
        {archived ? null : (
          <button className="tile tile--add" type="button" onClick={onBrowse}>
            <b aria-hidden="true">+</b>
            <span>Add source</span>
            <small>Drop, paste, or browse</small>
          </button>
        )}
        {images.map((image) => (
          <div className="tile-wrap" key={image.id}>
            <button className="tile" type="button" onClick={() => onOpen(image.id)} aria-label={image.name}>
              {urls[image.id] ? (
                <img src={urls[image.id]} alt="" loading="lazy" decoding="async" />
              ) : (
                <span className="tile__pending">Preparing</span>
              )}
              {image.status === "reading" ? <span className="tile__bar" /> : null}
              {image.isDuplicate ? <span className="tile__flag">Duplicate</span> : null}
              {image.status === "error" ? <span className="tile__flag tile__flag--error">Needs attention</span> : null}
              {image.marks.length > 0 ? (
                <span className="tile__count">
                  {image.marks.length}
                  <span className="sr">{image.marks.length === 1 ? " mark" : " marks"}</span>
                </span>
              ) : null}
              <span className="tile__name">{image.name}</span>
            </button>
            {archived ? (
              <button className="tile__restore" type="button" onClick={() => onRestore(image.id)}>
                Restore
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  )
}
