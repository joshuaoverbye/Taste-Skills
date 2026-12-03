export type ProjectSkill = {
  text: string
  source: "browser" | "bundled"
  updatedAt: number | null
}

const STORAGE_KEY = "marked.projectSkill"
export const BUNDLED_SKILL_URL = "/skills/project/SKILL.md"

export function saveProjectSkill(text: string): ProjectSkill {
  const trimmed = text.trim()
  const updatedAt = Date.now()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ text: trimmed, updatedAt }))
  return { text: trimmed, source: "browser", updatedAt }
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
