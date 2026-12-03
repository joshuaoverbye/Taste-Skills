import { useMemo, useState } from "react"
import { Markdown } from "../markdown"
import { copyText, downloadText } from "../download"
import { collapseDiff, diffLines, previousVersionNumber } from "../taste"
import type { SkillVersion } from "../types"

export function SkillView({
  state,
  progress,
  error,
  versions,
  selected,
  urls,
  install,
  onSelect,
  onBack,
  onRetry,
}: {
  state: "writing" | "done" | "error"
  progress: string
  error: string | null
  versions: SkillVersion[]
  selected: number | null
  urls: Record<string, string>
  install: string
  onSelect: (number: number) => void
  onBack: () => void
  onRetry: () => void
}) {
  const [tab, setTab] = useState<"document" | "changes">("changes")
  const [copied, setCopied] = useState<"install" | "markdown" | null>(null)
  const current = versions.find((version) => version.number === selected) ?? null
  const previousNumber = current ? previousVersionNumber(versions.map((version) => version.number), current.number) : null
  const previous = versions.find((version) => version.number === previousNumber) ?? null
  const diff = useMemo(() => {
    if (!current) return []
    return collapseDiff(diffLines(previous?.markdown ?? "", current.markdown))
  }, [current, previous])
  const changed = diff.some((line) => line.kind === "add" || line.kind === "del")

  function flash(kind: "install" | "markdown") {
    setCopied(kind)
    window.setTimeout(() => setCopied((value) => (value === kind ? null : value)), 1400)
  }

  return (
    <section className="studio">
      <aside className="studio__rail">
        <button className="btn" type="button" onClick={onBack}>
          Library
        </button>
        <p className="eyebrow">Versions</p>
        {versions.length === 0 ? <p className="quiet">Exports show up here.</p> : null}
        <div className="versions">
          {[...versions].reverse().map((version) => (
            <button
              key={version.number}
              type="button"
              className={version.number === current?.number ? "is-active" : ""}
              onClick={() => onSelect(version.number)}
            >
              <strong>v{version.number}</strong>
              <span>
                {formatWhen(version.createdAt)} · {version.imageCount} {version.imageCount === 1 ? "source" : "sources"}
              </span>
            </button>
          ))}
        </div>
      </aside>
      <div className="studio__main">
        {state === "writing" ? (
          <div className="skill__status">
            <h2>Exporting the skill</h2>
            <p>{progress}</p>
            <span className="tile__bar skill__barline" />
          </div>
        ) : null}
        {state === "error" ? (
          <div className="skill__status">
            <h2>The skill did not export.</h2>
            <p>{error}</p>
            <button className="btn btn--primary" type="button" onClick={onRetry}>
              Try again
            </button>
          </div>
        ) : null}
        {state === "done" && current ? (
          <>
            <div className="studio__tools">
              <div className="tabs" role="tablist">
                <button type="button" className={tab === "changes" ? "is-active" : ""} onClick={() => setTab("changes")}>
                  Changes
                </button>
                <button type="button" className={tab === "document" ? "is-active" : ""} onClick={() => setTab("document")}>
                  SKILL.md
                </button>
              </div>
              <div className="skill__actions">
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    void copyText(install).then(() => flash("install"))
                  }}
                >
                  {copied === "install" ? "Copied" : "Copy install command"}
                </button>
                <button className="btn" type="button" onClick={() => downloadText("SKILL.md", current.markdown)}>
                  Download SKILL.md
                </button>
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => {
                    void copyText(current.markdown).then(() => flash("markdown"))
                  }}
                >
                  {copied === "markdown" ? "Copied" : "Copy markdown"}
                </button>
              </div>
            </div>
            <p className="studio__path">
              Each export distills the whole source library into prose rules. Install writes the latest file to{" "}
              <code>.cursor/skills/taste/SKILL.md</code>. This view is v{current.number}. The image files stay in the library.
            </p>
            {tab === "changes" ? (
              <div className="changes">
                <section>
                  <h2>Sources added since the previous export</h2>
                  {current.added.length === 0 ? (
                    <p className="quiet">{previous ? "No sources were added. The rules were distilled from the same library." : "This is the first export, so every source in the library is new."}</p>
                  ) : (
                    <ul className="added">
                      {current.added.map((image) => (
                        <li key={image.id}>
                          {urls[image.id] ? <img src={urls[image.id]} alt="" /> : <span />}
                          <strong>{image.name}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                  {current.removed.length > 0 ? (
                    <p className="quiet">
                      Left the library since the previous export: {current.removed.map((image) => image.name).join(", ")}.
                    </p>
                  ) : null}
                </section>
                <section>
                  <h2>Rules changed</h2>
                  {!previous ? (
                    <p className="quiet">The next export will show a text diff against this version.</p>
                  ) : !changed ? (
                    <p className="quiet">The skill text matches the previous export.</p>
                  ) : (
                    <div className="diff">
                      {diff.map((line, index) =>
                        line.kind === "skip" ? (
                          <p key={index} className="diff__skip">
                            {line.count} unchanged {line.count === 1 ? "line" : "lines"}
                          </p>
                        ) : (
                          <p key={index} className={`diff__line diff__${line.kind}`}>
                            <span>{line.kind === "add" ? "+" : line.kind === "del" ? "−" : " "}</span>
                            {line.text || " "}
                          </p>
                        ),
                      )}
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <article className="skill__doc">
                <Markdown text={current.markdown} />
              </article>
            )}
          </>
        ) : null}
      </div>
    </section>
  )
}

function formatWhen(value: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value)
}
