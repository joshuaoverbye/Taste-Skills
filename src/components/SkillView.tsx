import { useState } from "react"
import { Markdown } from "../markdown"
import { copyText, downloadText } from "../download"

export function SkillView({
  state,
  skill,
  error,
  onBack,
  onRetry,
}: {
  state: "writing" | "done" | "error"
  skill: string | null
  error: string | null
  onBack: () => void
  onRetry: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <section className="skill">
      <div className="skill__bar">
        <button className="btn" type="button" onClick={onBack}>
          Back to references
        </button>
        {state === "done" && skill ? (
          <div className="skill__actions">
            <button
              className="btn"
              type="button"
              onClick={() => {
                void copyText(skill).then(() => {
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1400)
                })
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button className="btn btn--primary" type="button" onClick={() => downloadText("SKILL.md", skill)}>
              Download SKILL.md
            </button>
          </div>
        ) : null}
      </div>
      {state === "writing" ? (
        <div className="skill__status">
          <h2>Writing the skill</h2>
          <p>The readings and the parts you marked are going in together.</p>
        </div>
      ) : null}
      {state === "error" ? (
        <div className="skill__status">
          <h2>The skill did not write.</h2>
          <p>{error}</p>
          <button className="btn btn--primary" type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}
      {state === "done" && skill ? (
        <article className="skill__doc">
          <Markdown text={skill} />
        </article>
      ) : null}
    </section>
  )
}
