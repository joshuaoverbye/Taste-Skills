import { useRef, useState } from "react"
import { Markdown } from "../markdown"
import { copyText, downloadText } from "../download"
import type { ProjectSkillSource } from "../skills/projectSkill"

export function SkillView({
  state,
  skill,
  source,
  error,
  onBack,
  onRetry,
  onReplace,
  onClearBrowser,
}: {
  state: "loading" | "writing" | "ready" | "error"
  skill: string | null
  source: ProjectSkillSource | "fresh" | null
  error: string | null
  onBack: () => void
  onRetry: () => void
  onReplace: (text: string) => void
  onClearBrowser: (() => void) | null
}) {
  const [copied, setCopied] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  function readFile(file: File) {
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result.trim() : ""
      if (text) onReplace(text)
    }
    reader.readAsText(file)
  }

  return (
    <section className="skill">
      <div className="skill__bar">
        <button className="btn" type="button" onClick={onBack}>
          Back to references
        </button>
        {state === "ready" && skill ? (
          <div className="skill__actions">
            <button className="btn" type="button" onClick={() => fileRef.current?.click()}>
              Replace skill
            </button>
            {onClearBrowser ? (
              <button className="btn" type="button" onClick={onClearBrowser}>
                Use shipped skill
              </button>
            ) : null}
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
      {state === "loading" ? (
        <div className="skill__status">
          <h2>Opening the Project skill</h2>
          <p>Loading the skill that ships with Marked, or the one saved in this browser.</p>
        </div>
      ) : null}
      {state === "writing" ? (
        <div className="skill__status">
          <h2>Writing the skill</h2>
          <p>The readings and the parts you marked are going in together.</p>
        </div>
      ) : null}
      {state === "error" ? (
        <div className="skill__status">
          <h2>The skill is not available.</h2>
          <p>{error}</p>
          <div className="skill__status-actions">
            <button className="btn btn--primary" type="button" onClick={onRetry}>
              Try again
            </button>
            <button className="btn" type="button" onClick={() => fileRef.current?.click()}>
              Upload SKILL.md
            </button>
          </div>
        </div>
      ) : null}
      {state === "ready" && skill ? (
        <>
          {source ? (
            <p className="skill__meta">
              {source === "bundled"
                ? "Project skill shipped with this deploy · replace public/skills/project/SKILL.md to update staging for everyone"
                : source === "browser"
                  ? "Saved in this browser · also paste into public/skills/project/SKILL.md so staging visitors share it"
                  : "Just written from your marks · saved in this browser"}
            </p>
          ) : null}
          <article className="skill__doc">
            <Markdown text={skill} />
          </article>
        </>
      ) : null}
      <input
        ref={fileRef}
        className="sr"
        type="file"
        accept=".md,text/markdown,text/plain"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) readFile(file)
          event.target.value = ""
        }}
      />
    </section>
  )
}
