import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { chunkRuleResults, chunkSynthesizedNotes } from "../src/chunking.ts"
import { duplicateTarget, freshLibraryItems, libraryAfterOpen, normalizeImage, sourcesNeedingRead } from "../src/library.ts"
import { analysisModelList, providerForRequestKey, resolveModelAccess } from "../src/models.ts"
import { HOSTED_API_MESSAGE, visionFailureMessage } from "../src/visionError.ts"
import { skillFailureMessage, withOneRetry } from "../src/retryStep.ts"
import { FLOOR_RULES, FLOOR_RULES_END, FLOOR_RULES_START, SKILL_HEADINGS, validateSkillMarkdown } from "../src/skillFormat.ts"

assert.equal(freshLibraryItems().length, 0)
assert.equal(libraryAfterOpen([]).length, 0)
assert.equal(libraryAfterOpen(undefined).length, 0)

const kept = libraryAfterOpen([
  {
    id: "kept-id",
    name: "from-before.png",
    type: "image/png",
    width: 10,
    height: 12,
    createdAt: 5,
    reading: "old reading",
    readingSource: "measured",
    marks: [],
    status: "ready",
    summary: "old",
  },
])
assert.equal(kept.length, 1)
assert.equal(kept[0]?.id, "kept-id")
assert.equal(kept[0]?.basename, "from-before.png")
assert.equal(kept[0]?.storageKey, "idb://tasteskills/blobs/kept-id")
assert.equal(normalizeImage({ id: "" }), null)

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8")
const board = readFileSync(new URL("../src/components/Board.tsx", import.meta.url), "utf8")
assert.equal(/samples\/|loadSamples|Try samples|pills\.png|shadows\.png|type\.png/.test(app + board), false)
assert.equal(existsSync(new URL("../public/samples", import.meta.url)), false)
assert.equal(existsSync(new URL("../public/skills/project/SKILL.md", import.meta.url)), false)

const notes = Array.from({ length: 25 }, (_, index) => ({
  id: `img_${index}`,
  createdAt: index,
  file: `img_${index}.md`,
  text: `note ${index}`,
}))
const chunks = chunkSynthesizedNotes(notes, 10)
assert.deepEqual(chunks.map((chunk) => chunk.notes.length), [10, 10, 5])
const groups = chunkRuleResults(
  chunks.map((chunk) => ({ id: chunk.id, files: [], text: chunk.id })),
  6,
)
assert.equal(groups.length, 1)

const many = Array.from({ length: 13 }, (_, index) => ({ id: `chunk_${index}`, files: [], text: "rule" }))
assert.deepEqual(chunkRuleResults(many, 6).map((group) => group.length), [6, 6, 1])

const original = { id: "a", sha256: "abc", isDuplicate: false, createdAt: 1 }
assert.equal(duplicateTarget([original], "abc", "b"), "a")
assert.equal(duplicateTarget([original], "abc", "a"), null)

const missing = resolveModelAccess({ model: "anthropic/claude-sonnet-4-6", env: {} })
assert.equal(missing.ok, false)
if (!missing.ok) assert.match(missing.error, /Anthropic/)

const routerDespiteOpenAI = resolveModelAccess({
  model: "anthropic/claude-sonnet-4-6",
  requestKey: "sk-or-test",
  requestProvider: "openai",
  env: {},
})
assert.equal(routerDespiteOpenAI.ok, true)
if (routerDespiteOpenAI.ok) {
  assert.equal(routerDespiteOpenAI.provider, "openrouter")
  assert.equal(routerDespiteOpenAI.apiModel, "anthropic/claude-sonnet-4.6")
}

const routerDespiteAnthropic = resolveModelAccess({
  model: "openai/gpt-5.5",
  requestKey: "sk-or-test",
  requestProvider: "anthropic",
  env: {},
})
assert.equal(routerDespiteAnthropic.ok, true)
if (routerDespiteAnthropic.ok) {
  assert.equal(routerDespiteAnthropic.provider, "openrouter")
  assert.equal(routerDespiteAnthropic.apiModel, "openai/gpt-5.5")
}

const directAnthropic = resolveModelAccess({
  model: "anthropic/claude-sonnet-4-6",
  requestKey: "sk-ant-test",
  requestProvider: "anthropic",
  env: {},
})
assert.equal(directAnthropic.ok, true)
if (directAnthropic.ok) {
  assert.equal(directAnthropic.provider, "anthropic")
  assert.equal(directAnthropic.apiModel, "claude-sonnet-4-6")
}

assert.equal(providerForRequestKey("sk-or-test", "auto"), "openrouter")
assert.equal(providerForRequestKey("sk-or-test", undefined), "openrouter")
assert.equal(providerForRequestKey("sk-or-test", "openai"), "openrouter")
assert.equal(providerForRequestKey("sk-or-test", "anthropic"), "openrouter")
assert.equal(providerForRequestKey("sk-ant-test", "anthropic"), "anthropic")
assert.equal(providerForRequestKey("sk-test", "openai"), "openai")

assert.equal(visionFailureMessage(404, "Not Found"), HOSTED_API_MESSAGE)
assert.equal(visionFailureMessage(500, "plain text"), HOSTED_API_MESSAGE)
assert.equal(visionFailureMessage(400, JSON.stringify({ error: "Cannot read with openai/gpt-5.5." })), "Cannot read with openai/gpt-5.5.")

const stuck = sourcesNeedingRead([
  { id: "err", archived: false, isDuplicate: false, status: "error", fusedNote: null },
  { id: "blank", archived: false, isDuplicate: false, status: "ready", fusedNote: null },
  { id: "reading", archived: false, isDuplicate: false, status: "reading", fusedNote: null },
  { id: "done", archived: false, isDuplicate: false, status: "ready", fusedNote: "note" },
  { id: "dup", archived: false, isDuplicate: true, status: "error", fusedNote: null },
  { id: "archived", archived: true, isDuplicate: false, status: "error", fusedNote: null },
])
assert.deepEqual(stuck, ["err", "blank"])

const parsed = analysisModelList("only-one")
assert.ok(parsed.error)

const headings = SKILL_HEADINGS.map((heading) => `## ${heading}\n\nUse a specific constraint.`).join("\n\n")
const skill = validateSkillMarkdown(`---\nname: "other"\ndescription: "Quiet rules."\nextra: no\n---\n\n# Taste\n\n${headings}\n`)
assert.match(skill, /website, UI/)
assert.equal(skill.includes("data:image"), false)
assert.equal(skill.split(FLOOR_RULES_START).length - 1, 1)
assert.ok(skill.includes(FLOOR_RULES))
const again = validateSkillMarkdown(skill)
assert.equal(again.split(FLOOR_RULES_START).length - 1, 1)
assert.equal(again.split(FLOOR_RULES_END).length - 1, 1)
const foundHeadings = [...again.matchAll(/^## (.+)$/gm)].map((match) => match[1])
assert.deepEqual(foundHeadings, [...SKILL_HEADINGS])
const frontmatter = again.match(/^---\n([\s\S]*?)\n---/)
assert.ok(frontmatter)
assert.deepEqual(
  frontmatter[1].split("\n").map((line) => line.slice(0, line.indexOf(":"))),
  ["name", "description"],
)
assert.match(frontmatter[1], /^name: "taste"$/m)
const emptyDefaults = SKILL_HEADINGS.map((heading) =>
  heading === "Non-negotiable defaults" ? `## ${heading}\n` : `## ${heading}\n\nKeep this.`,
).join("\n")
const withEmpty = validateSkillMarkdown(`---\nname: "taste"\ndescription: "Build a website UI."\n---\n\n# Taste\n\n${emptyDefaults}\n`)
const defaultsAt = withEmpty.indexOf("## Non-negotiable defaults")
const floorAt = withEmpty.indexOf(FLOOR_RULES_START)
const nextHeading = withEmpty.indexOf("## Typography")
assert.ok(defaultsAt >= 0 && floorAt > defaultsAt && floorAt < nextHeading)
assert.equal(withEmpty.split(FLOOR_RULES_START).length - 1, 1)
assert.throws(() => validateSkillMarkdown("# Taste\n\nNo frontmatter."))

assert.equal(
  skillFailureMessage(504, "Vercel Runtime Timeout Error: Task timed out after 60 seconds", "rule extraction for chunk_01"),
  "The model took too long on rule extraction for chunk_01. Try again.",
)
assert.equal(
  skillFailureMessage(500, "A server error has occurred\nFUNCTION_INVOCATION_FAILED", "the skill write"),
  "The model took too long on the skill write. Try again.",
)
assert.equal(
  skillFailureMessage(400, JSON.stringify({ error: "Cannot read with openai/gpt-5.5. Add an OpenAI key." }), "rule merge"),
  "Cannot read with openai/gpt-5.5. Add an OpenAI key.",
)
let attempts = 0
const recovered = await withOneRetry("rule extraction for chunk_02", async () => {
  attempts += 1
  if (attempts === 1) throw new Error("The model took too long on rule extraction. Try again.")
  return "rules"
})
assert.equal(recovered, "rules")
assert.equal(attempts, 2)
await assert.rejects(
  withOneRetry("rule extraction for chunk_03", async () => {
    throw new Error("Task timed out after 60 seconds")
  }),
  /The model took too long on rule extraction for chunk_03/,
)
let keyAttempts = 0
await assert.rejects(
  withOneRetry("the skill write", async () => {
    keyAttempts += 1
    throw new Error("Cannot read with openai/gpt-5.5. Add an OpenAI key.")
  }),
  /Add an OpenAI key/,
)
assert.equal(keyAttempts, 1)

console.log("library checks passed")
