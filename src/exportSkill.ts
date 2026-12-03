import { analyzeImage, fuseNotes, imagePayload, writeSkill } from "./api"
import { chunkRuleResults, chunkSynthesizedNotes, type RuleDraft } from "./chunking"
import { loadBlob, loadRuleChunks, saveRuleChunks } from "./db"
import { libraryImages } from "./combine"
import {
  DEFAULT_RULE_MODEL,
  DEFAULT_SKILL_MODEL,
  DEFAULT_SYNTHESIS_MODEL,
  RULE_CHUNK_SIZE,
  RULE_MERGE_FAN_IN,
  analysisModelList,
  namedModel,
} from "./models"
import { validateSkillMarkdown } from "./skillFormat"
import type { ImageRecord, RuleChunkCache, Settings, SkillSource } from "./types"

export type BuildProgress = { label: string }

export async function buildSkill(options: {
  images: ImageRecord[]
  settings: Settings
  configured: boolean
  blockedReason?: string | null
  onProgress: (progress: BuildProgress) => void
  onImage: (id: string, partial: Partial<ImageRecord>) => void
}): Promise<{ markdown: string; source: SkillSource }> {
  if (!options.configured) {
    throw new Error(options.blockedReason || "Export needs both vision models. Add the missing key and try again.")
  }
  const library = libraryImages(options.images)
  if (library.length === 0) throw new Error("Add a source before exporting. The library starts empty.")
  const unique = library.filter((image) => !image.isDuplicate)
  if (unique.length === 0) {
    throw new Error("Every source in the library is a duplicate. Add a distinct image before exporting.")
  }
  const { error: modelError } = analysisModelList(options.settings.analysisModels)
  if (modelError) throw new Error(modelError)

  options.onProgress({ label: `Checking notes for ${unique.length} sources in the library…` })
  for (const image of unique) {
    await ensureFused(image, options)
  }
  const notes = unique.map((image) => ({
      id: image.id,
      createdAt: image.createdAt,
      file: `${image.id}.md`,
      text: image.fusedNote || "",
    }))
  if (notes.some((note) => !note.text.trim())) {
    throw new Error("A source is still missing its fused note. Export was not saved.")
  }

  const chunks = chunkSynthesizedNotes(notes, RULE_CHUNK_SIZE)
  const cached = await loadRuleChunks()
  const nextCache: RuleChunkCache[] = []
  const drafts: RuleDraft[] = []
  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index]
    const hit = cached.find((item) => item.key === chunk.key)
    if (hit) {
      drafts.push({ id: chunk.id, files: chunk.notes.map((note) => note.file), text: hit.text })
      nextCache.push(hit)
      continue
    }
    options.onProgress({
      label: `Extracting rules for ${chunk.id} (${index + 1} of ${chunks.length}) from the full library…`,
    })
    const text = await writeSkill(
      options.settings,
      chunk.notes.map((note) => note.text).join("\n\n---\n\n"),
      "rules",
      namedModel(options.settings.ruleModel, DEFAULT_RULE_MODEL),
      `rule extraction for ${chunk.id}`,
    )
    drafts.push({ id: chunk.id, files: chunk.notes.map((note) => note.file), text })
    nextCache.push({ id: chunk.id, key: chunk.key, text })
    await saveRuleChunks(nextCache)
  }

  let layer = drafts
  let level = 1
  while (layer.length > RULE_MERGE_FAN_IN) {
    const groups = chunkRuleResults(layer, RULE_MERGE_FAN_IN)
    const merged: RuleDraft[] = []
    for (let index = 0; index < groups.length; index += 1) {
      const id = `merge_${String(level).padStart(2, "0")}_${String(index + 1).padStart(2, "0")}`
      options.onProgress({ label: `Merging rule chunks into ${id}…` })
      const text = await writeSkill(
        options.settings,
        groups[index].map((item) => item.text).join("\n\n---\n\n"),
        "merge",
        namedModel(options.settings.ruleModel, DEFAULT_RULE_MODEL),
        `rule merge ${id}`,
      )
      merged.push({ id, files: groups[index].flatMap((item) => item.files), text })
    }
    layer = merged
    level += 1
  }

  options.onProgress({ label: "Merging the full library into one rule set…" })
  const ruleSet = await writeSkill(
    options.settings,
    layer.map((item) => item.text).join("\n\n---\n\n"),
    "merge",
    namedModel(options.settings.ruleModel, DEFAULT_RULE_MODEL),
    "the final rule merge",
  )
  options.onProgress({ label: "Writing SKILL.md from the rule set…" })
  const skill = await writeSkill(
    options.settings,
    ruleSet,
    "skill",
    namedModel(options.settings.skillModel, DEFAULT_SKILL_MODEL),
    "the skill write",
  )
  return { markdown: validateSkillMarkdown(skill), source: "model" }
}

export async function refreshSource(
  image: ImageRecord,
  options: {
    settings: Settings
    onProgress: (progress: BuildProgress) => void
    onImage: (id: string, partial: Partial<ImageRecord>) => void
  },
) {
  await ensureFused(image, options)
}

async function ensureFused(
  image: ImageRecord,
  options: {
    settings: Settings
    onProgress: (progress: BuildProgress) => void
    onImage: (id: string, partial: Partial<ImageRecord>) => void
  },
) {
  const models = analysisModelList(options.settings.analysisModels).models
  const missing = models.filter((model) => !image.rawNotes.some((note) => note.model === model && note.text.trim()))
  if (missing.length === 0 && image.fusedNote?.trim()) return
  const blob = await loadBlob(image.id)
  if (!blob) throw new Error(`The stored file for ${image.basename} could not be opened.`)
  const payload = await imagePayload(blob)
  let notes = [...image.rawNotes]
  for (const model of missing) {
    options.onProgress({ label: `Reading ${image.basename} with ${model}…` })
    const text = await analyzeImage(options.settings, {
      model,
      name: image.basename,
      width: image.width,
      height: image.height,
      ...payload,
    })
    notes = notes.filter((note) => note.model !== model).concat({ model, text, createdAt: Date.now() })
    options.onImage(image.id, { rawNotes: notes, status: "reading", error: undefined })
    image.rawNotes = notes
  }
  options.onProgress({ label: `Fusing notes for ${image.basename}…` })
  const fused = await fuseNotes(options.settings, {
    model: namedModel(options.settings.synthesisModel, DEFAULT_SYNTHESIS_MODEL),
    name: image.basename,
    width: image.width,
    height: image.height,
    ...payload,
    analyses: notes.map((note) => ({ model: note.model, text: note.text })),
    marks: image.marks.map((mark) => mark.text),
  })
  const summary = fused.split("\n").map((line) => line.trim()).find((line) => line && !line.startsWith("#")) || image.basename
  options.onImage(image.id, {
    rawNotes: notes,
    fusedNote: fused,
    fusedAt: Date.now(),
    reading: fused,
    readingSource: "model",
    summary: summary.slice(0, 180),
    status: "ready",
    error: undefined,
  })
  image.fusedNote = fused
  image.fusedAt = Date.now()
}
