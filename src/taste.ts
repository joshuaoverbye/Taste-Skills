export const SKILL_NAME = "taste"
export const LIBRARY_LIMIT = 200
export const CANONICAL_SKILL_PATH = ".cursor/skills/taste/SKILL.md"
export const REPO_SKILL_PATH = "skills/taste/SKILL.md"
export const CHUNK_IMAGE_LIMIT = 8
export const CHUNK_CHAR_BUDGET = 12_000

const TRIGGER =
  "Use this skill whenever asked to build, design, restyle, or review a website, UI, screen, component, or visual design."

export const TASTE_DESCRIPTION = `Joshua's design taste. ${TRIGGER} Apply it as the default taste starting point.`

export function installCommand(origin: string): string {
  const base = origin.replace(/\/$/, "")
  return `mkdir -p .cursor/skills/taste && curl -fsSL ${base}/api/taste/latest -o .cursor/skills/taste/SKILL.md`
}

export function chunkRecords<T>(items: T[], noteFor: (item: T) => string): T[][] {
  const chunks: T[][] = []
  let current: T[] = []
  let size = 0
  for (const item of items) {
    const length = noteFor(item).length
    if (current.length > 0 && (current.length >= CHUNK_IMAGE_LIMIT || size + length > CHUNK_CHAR_BUDGET)) {
      chunks.push(current)
      current = []
      size = 0
    }
    current.push(item)
    size += length
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

export function ensureSkillDocument(raw: string): string {
  const extracted = extractSkill(raw)
  const description = mergeDescription(readDescription(extracted))
  let body = stripFrontmatter(extracted).trim()
  if (!body) body = "# Taste\n\nApply the reference library as the default visual direction."
  if (!/^#\s/m.test(body)) body = `# Taste\n\n${body}`
  return `---\nname: ${SKILL_NAME}\ndescription: ${JSON.stringify(description)}\n---\n\n${body}\n`
}

function extractSkill(raw: string): string {
  const text = raw.trim()
  const front = text.search(/^---\s*$/m)
  if (front >= 0) return text.slice(front).trim()
  const heading = text.search(/^#\s/m)
  if (heading >= 0) return text.slice(heading).trim()
  return text
}

function stripFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/)
  return match ? markdown.slice(match[0].length) : markdown
}

function readDescription(markdown: string): string {
  const front = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!front) return ""
  const line = front[1].split(/\r?\n/).find((entry) => entry.trim().startsWith("description:"))
  if (!line) return ""
  const value = line.slice(line.indexOf(":") + 1).trim()
  if (value.startsWith('"')) {
    try {
      const parsed = JSON.parse(value) as unknown
      return typeof parsed === "string" ? parsed : value
    } catch {
      return value.replace(/^"|"$/g, "")
    }
  }
  return value.replace(/^['"]|['"]$/g, "")
}

function mergeDescription(model: string): string {
  const clean = model.replace(/\s+/g, " ").trim()
  if (!clean) return TASTE_DESCRIPTION
  const mentionsWork = /website/i.test(clean) && /(\bUI\b|visual design|screen)/i.test(clean)
  if (mentionsWork) return clean
  return `${clean} ${TRIGGER}`
}

export type DiffRow = { kind: "ctx" | "add" | "del"; text: string }
export type DiffLine = DiffRow | { kind: "skip"; count: number }

export function diffLines(before: string, after: string): DiffRow[] {
  const a = before.replace(/\r\n/g, "\n").split("\n")
  const b = after.replace(/\r\n/g, "\n").split("\n")
  if (a.length * b.length > 800_000) {
    return [...a.map((text) => ({ kind: "del" as const, text })), ...b.map((text) => ({ kind: "add" as const, text }))]
  }
  const n = a.length
  const m = b.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out: DiffRow[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "ctx", text: a[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "del", text: a[i] })
      i += 1
    } else {
      out.push({ kind: "add", text: b[j] })
      j += 1
    }
  }
  while (i < n) out.push({ kind: "del", text: a[i++] })
  while (j < m) out.push({ kind: "add", text: b[j++] })
  return out
}

export function collapseDiff(rows: DiffRow[], context = 2): DiffLine[] {
  const keep = rows.map((row) => row.kind !== "ctx")
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index].kind === "ctx") continue
    const start = Math.max(0, index - context)
    const end = Math.min(rows.length - 1, index + context)
    for (let cursor = start; cursor <= end; cursor += 1) keep[cursor] = true
  }
  const out: DiffLine[] = []
  let skipped = 0
  for (let index = 0; index < rows.length; index += 1) {
    if (!keep[index]) {
      skipped += 1
      continue
    }
    if (skipped > 0) {
      out.push({ kind: "skip", count: skipped })
      skipped = 0
    }
    out.push(rows[index])
  }
  if (skipped > 0) out.push({ kind: "skip", count: skipped })
  return out
}

export function previousVersionNumber(numbers: number[], current: number): number | null {
  const earlier = numbers.filter((number) => number < current)
  if (earlier.length === 0) return null
  return Math.max(...earlier)
}
