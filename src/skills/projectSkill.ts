export type ProjectSkillSource = "browser" | "bundled"

export type ProjectSkill = {
  text: string
  source: ProjectSkillSource
  updatedAt: number | null
}

const STORAGE_KEY = "marked.projectSkill"
export const BUNDLED_SKILL_URL = "/skills/project/SKILL.md"

export function loadStoredProjectSkill(): ProjectSkill | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { text?: string; updatedAt?: number }
    const text = parsed.text?.trim()
    if (!text) return null
    return { text, source: "browser", updatedAt: parsed.updatedAt ?? null }
  } catch {
    return null
  }
}

export function saveProjectSkill(text: string): ProjectSkill {
  const trimmed = text.trim()
  const updatedAt = Date.now()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ text: trimmed, updatedAt }))
  return { text: trimmed, source: "browser", updatedAt }
}

export function clearStoredProjectSkill() {
  localStorage.removeItem(STORAGE_KEY)
}

export async function fetchBundledProjectSkill(): Promise<ProjectSkill | null> {
  try {
    const response = await fetch(BUNDLED_SKILL_URL, { cache: "no-store" })
    if (!response.ok) return null
    const text = (await response.text()).trim()
    if (!text) return null
    return { text, source: "bundled", updatedAt: null }
  } catch {
    return null
  }
}

/** Prefer a browser-saved skill; fall back to the shipped Project skill. */
export async function resolveProjectSkill(): Promise<ProjectSkill | null> {
  return loadStoredProjectSkill() ?? (await fetchBundledProjectSkill())
}
