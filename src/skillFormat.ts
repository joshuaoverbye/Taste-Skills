export const SKILL_HEADINGS = [
  "Use this skill when",
  "Core directive",
  "Non-negotiable defaults",
  "Typography",
  "Color",
  "Surfaces, shadows, and borders",
  "Layout, spacing, and density",
  "Details, states, and components",
  "Content neutrality",
  "Forbidden shortcuts",
  "Generation checklist",
] as const

const TRIGGER =
  "Use this skill whenever asked to build, design, restyle, or review a website, UI, screen, component, or visual design."

export function validateSkillMarkdown(raw: string): string {
  const text = stripEmbeddedImageData(raw).trim()
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!front) throw new Error("The skill writer did not return YAML frontmatter. Export was not saved.")
  const description = readField(front[1], "description")
  if (!description) throw new Error("The skill writer omitted the description. Export was not saved.")
  let body = front[2].trim()
  body = body.replace(/^<skill-body>\s*/i, "").replace(/\s*<\/skill-body>\s*$/i, "").trim()
  for (const heading of SKILL_HEADINGS) {
    const pattern = new RegExp(`^##\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m")
    if (!pattern.test(body)) {
      throw new Error(`The skill writer omitted the “${heading}” section. Export was not saved.`)
    }
  }
  const usable = /website/i.test(description) && /(\bUI\b|visual design|screen)/i.test(description)
    ? description
    : `${description} ${TRIGGER}`
  if (!body.startsWith("#")) body = `# Taste\n\n${body}`
  return `---\nname: "taste"\ndescription: ${JSON.stringify(usable)}\n---\n\n${body}\n`
}

export function stripEmbeddedImageData(markdown: string): string {
  return markdown.replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]{16,}/gi, "")
}

function readField(frontmatter: string, key: string): string {
  const line = frontmatter.split(/\r?\n/).find((entry) => entry.trim().startsWith(`${key}:`))
  if (!line) return ""
  const value = line.slice(line.indexOf(":") + 1).trim()
  if (value.startsWith('"')) {
    try {
      const parsed = JSON.parse(value) as unknown
      return typeof parsed === "string" ? parsed.trim() : ""
    } catch {
      return value.replace(/^"|"$/g, "").trim()
    }
  }
  return value.replace(/^['"]|['"]$/g, "").trim()
}
