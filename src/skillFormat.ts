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

export const FLOOR_RULES_START = "<!-- taste-floor-rules -->"
export const FLOOR_RULES_END = "<!-- /taste-floor-rules -->"

export const FLOOR_RULES = `These are floor rules. Image-derived rules may tighten or specialize them, but they must not remove or contradict them.

**Spacing**

- Make every gap, padding, and margin a multiple of 4px.
- Use only these steps: 4, 8, 12, 16, 24, 32, 48, 64.
- Make paragraph and block gaps larger than single-line spacing.
- When a list item sits next to another list item (bullets, checklists, toggles, numbered lists, or lists of pages and rows), use a smaller gap than between paragraphs, so lists chunk together while paragraphs keep room to breathe.

**Type**

- Use three roles.
- Use a sans for UI and body. Fallback stack: system-ui, -apple-system, "Segoe UI", sans-serif.
- Use a serif or a display face for long reading and for headlines when the references call for it. Fallback stack: "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif.
- Use a mono for code and figures. Fallback stack: ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace.
- Set body text at 16px or larger, with line-height about 1.5.
- Write headings in sentence case.
- Use one fixed type scale. Do not invent ad-hoc sizes.

**Text color**

- Never use pure #000 or pure #fff for text on a surface.
- Set body text to a warm near-black, around #1a1a1a to #37352f.
- Keep muted text at a contrast of at least 4.5:1.
- Tint neutrals slightly toward the dominant hue of the references instead of using a flat gray.

**Color tokens**

- Define the same token names in every palette, including light and dark: bg, surface, border, text, text-muted, accent, success, warning, danger.
- Make components reference only these names, never a raw hex.
- Take the values from the reference images. The names and this rule stay fixed.
- Use one accent color unless the references clearly use more.`

function floorRulesBlock(): string {
  return `${FLOOR_RULES_START}\n${FLOOR_RULES}\n${FLOOR_RULES_END}`
}

function injectFloorRules(body: string): string {
  const stripped = body
    .replace(new RegExp(`${escapeRegExp(FLOOR_RULES_START)}[\\s\\S]*?${escapeRegExp(FLOOR_RULES_END)}\\n*`, "g"), "")
    .replace(/\n{3,}/g, "\n\n")
  const match = stripped.match(/^## Non-negotiable defaults[^\S\n]*$/m)
  if (!match || match.index === undefined) {
    throw new Error("The skill writer omitted the “Non-negotiable defaults” section. Export was not saved.")
  }
  const insertAt = match.index + match[0].length
  const before = stripped.slice(0, insertAt).replace(/\s*$/, "")
  const after = stripped.slice(insertAt).replace(/^\s*/, "")
  return `${before}\n\n${floorRulesBlock()}${after ? `\n\n${after}` : ""}\n`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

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
  body = injectFloorRules(body).trim()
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
