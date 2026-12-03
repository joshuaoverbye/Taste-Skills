import { useEffect, useState } from "react"
import type { Settings as SettingsShape, VisionInfo } from "../types"

export function Settings({
  value,
  vision,
  onClose,
  onSave,
}: {
  value: SettingsShape
  vision: VisionInfo | null
  onClose: () => void
  onSave: (settings: SettingsShape) => Promise<VisionInfo>
}) {
  const [draft, setDraft] = useState(value)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div className="dialog" role="presentation" onMouseDown={onClose}>
      <form
        className="sheet"
        role="dialog"
        aria-labelledby="vision-title"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          if (checking) return
          setChecking(true)
          setResult(null)
          void onSave(draft)
            .then((info) => {
              setResult(
                info.configured
                  ? { ok: true, text: `Key accepted: ${info.provider ?? "openrouter"}` }
                  : { ok: false, text: info.error || "The key was not accepted." },
              )
            })
            .catch((error: unknown) => {
              setResult({
                ok: false,
                text: error instanceof Error && error.message ? error.message : "The vision check failed.",
              })
            })
            .finally(() => setChecking(false))
        }}
      >
        <p className="eyebrow">Vision</p>
        <h2 id="vision-title">Generate the readings</h2>
        <p className="sheet__lead">
          A key lets each image get a written description. Marks still work without one. A key typed here
          stays on this machine. A key that starts with sk-or- is always sent to OpenRouter, even if
          Provider is set to OpenAI or Anthropic.
        </p>
        {checking ? <p className="sheet__status">Checking the key…</p> : null}
        {result ? (
          <p className={result.ok ? "sheet__status" : "sheet__status sheet__status--error"}>{result.text}</p>
        ) : vision?.error ? (
          <p className="sheet__status sheet__status--error">{vision.error}</p>
        ) : null}
        {vision?.source === "environment" && !draft.apiKey && !vision.error ? (
          <p className="sheet__status">
            Using {vision.provider} from the environment{vision.model ? ` · ${vision.model}` : ""}.
          </p>
        ) : null}
        <label>
          Provider
          <select
            value={draft.provider}
            onChange={(event) =>
              setDraft({ ...draft, provider: event.target.value as SettingsShape["provider"] })
            }
          >
            <option value="auto">Automatic</option>
            <option value="openrouter">OpenRouter</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        <label>
          Model
          <input
            value={draft.model}
            placeholder="Leave blank for the default"
            onChange={(event) => setDraft({ ...draft, model: event.target.value })}
          />
        </label>
        <label>
          Analysis models
          <input
            value={draft.analysisModels}
            placeholder="openai/gpt-5.5, anthropic/claude-sonnet-4-6"
            onChange={(event) => setDraft({ ...draft, analysisModels: event.target.value })}
          />
        </label>
        <label>
          Synthesis model
          <input
            value={draft.synthesisModel}
            placeholder="openai/gpt-5.5"
            onChange={(event) => setDraft({ ...draft, synthesisModel: event.target.value })}
          />
        </label>
        <label>
          Rule model
          <input
            value={draft.ruleModel}
            placeholder="openai/gpt-5.5"
            onChange={(event) => setDraft({ ...draft, ruleModel: event.target.value })}
          />
        </label>
        <label>
          Skill model
          <input
            value={draft.skillModel}
            placeholder="openai/gpt-5.5"
            onChange={(event) => setDraft({ ...draft, skillModel: event.target.value })}
          />
        </label>
        <label>
          API key
          <input
            type="password"
            value={draft.apiKey}
            autoComplete="off"
            placeholder="sk-or-… or sk-…"
            onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={draft.rememberKey}
            onChange={(event) => setDraft({ ...draft, rememberKey: event.target.checked })}
          />
          Remember the key in this browser
        </label>
        <div className="sheet__actions">
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn--primary" type="submit" disabled={checking}>
            {checking ? "Checking…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  )
}
