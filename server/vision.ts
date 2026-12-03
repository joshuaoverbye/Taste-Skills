import type { IncomingMessage, ServerResponse } from "node:http"
import { handleTaste } from "./taste"
import { isTimeoutError } from "../src/retryStep"
import { FLOOR_RULES, SKILL_HEADINGS } from "../src/skillFormat"
import {
  DEFAULT_RULE_MODEL,
  DEFAULT_SKILL_MODEL,
  DEFAULT_SYNTHESIS_MODEL,
  analysisModelList,
  namedModel,
  openRouterModel,
  providerForRequestKey,
  resolveModelAccess,
  type ProviderName,
} from "../src/models"

type Env = Record<string, string | undefined>

type Resolved = {
  provider: ProviderName
  key: string
  model: string
  source: "environment" | "request"
}

const MODEL_TIMEOUT_MS = 240_000

const DEFAULT_MODELS: Record<ProviderName, string> = {
  openrouter: "openai/gpt-4.1-mini",
  openai: "gpt-4.1-mini",
  anthropic: "claude-sonnet-4-5",
}

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
  url: string,
): Promise<void> {
  if (await handleTaste(req, res, url)) return

  if (req.method === "GET" && url === "/api/vision") {
    send(res, 200, visionStatus(env, headerConfig(req)))
    return
  }

  if (req.method === "POST" && (url === "/api/describe" || url === "/api/analyze" || url === "/api/fuse" || url === "/api/skill")) {
    const body = JSON.parse(await readBody(req)) as Record<string, unknown>
    const requestedModel = stringField(body, "model")
    const mode = stringField(body, "mode")
    const model =
      requestedModel ||
      (url === "/api/fuse"
        ? namedModel(header(req, "x-synthesis-model"), DEFAULT_SYNTHESIS_MODEL)
        : url === "/api/skill"
          ? namedModel(header(req, mode === "skill" ? "x-skill-model" : "x-rule-model"), mode === "skill" ? DEFAULT_SKILL_MODEL : DEFAULT_RULE_MODEL)
          : "")
    const access = resolveModelAccess({
      model: model || header(req, "x-model") || DEFAULT_SYNTHESIS_MODEL,
      requestKey: header(req, "x-api-key"),
      requestProvider: header(req, "x-provider"),
      env: envKeys(env),
    })
    if (!access.ok) {
      send(res, 400, { error: access.error })
      return
    }
    const resolved: Resolved = {
      provider: access.provider,
      key: access.key,
      model: access.apiModel,
      source: access.source,
    }
    if (url === "/api/fuse") {
      send(res, 200, { note: await fuse(resolved, body) })
      return
    }
    if (url === "/api/skill") {
      send(res, 200, { skill: await skill(resolved, body) })
      return
    }
    send(res, 200, { reading: await describe(resolved, body) })
    return
  }

  send(res, 404, { error: "Not found." })
}

function headerConfig(req: IncomingMessage): {
  provider?: string
  model?: string
  key?: string
  analysisModels?: string
  ruleModel?: string
  skillModel?: string
} {
  return {
    provider: header(req, "x-provider"),
    model: header(req, "x-synthesis-model") || header(req, "x-model"),
    key: header(req, "x-api-key"),
    analysisModels: header(req, "x-analysis-models"),
    ruleModel: header(req, "x-rule-model"),
    skillModel: header(req, "x-skill-model"),
  }
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

export function resolveVision(
  env: Env,
  input: { provider?: string; model?: string; key?: string },
): Resolved | null {
  const requested = input.provider?.trim()
  const modelOverride = input.model?.trim()
  const headerKey = input.key?.trim()
  if (headerKey) {
    const provider = providerForRequestKey(headerKey, requested)
    const model = modelOverride || DEFAULT_MODELS[provider]
    return {
      provider,
      key: headerKey,
      model: provider === "openrouter" ? openRouterModel(model) : model,
      source: "request",
    }
  }
  const order: ProviderName[] = isProvider(requested)
    ? [requested]
    : ["openrouter", "openai", "anthropic"]
  for (const provider of order) {
    const key = envKey(env, provider)
    if (!key) continue
    const model = modelOverride || DEFAULT_MODELS[provider]
    return {
      provider,
      key,
      model: provider === "openrouter" ? openRouterModel(model) : model,
      source: "environment",
    }
  }
  return null
}

async function describe(resolved: Resolved, body: Record<string, unknown>): Promise<string> {
  const name = stringField(body, "name") || "reference"
  const mediaType = stringField(body, "mediaType") || "image/jpeg"
  const dataBase64 = stringField(body, "dataBase64")
  const width = numberField(body, "width")
  const height = numberField(body, "height")
  if (!dataBase64) throw new Error("The image was missing.")
  const prompt = [
    "You are writing the default visual note for one reference in a design-taste corpus.",
    "Look only at what is visible. Ignore what the product, brand, or document is for.",
    "Describe layout, spacing, color, type, texture, shadows, corner shape, density, and hierarchy.",
    "The person who saved this image will add their own notes about which parts matter. Write the neutral reading, not a verdict.",
    "",
    `File: ${name}`,
    `Dimensions: ${width || "unknown"}×${height || "unknown"}`,
    "",
    "Write markdown with exactly these sections:",
    "",
    "## Summary",
    "Two to four sentences. Name the shapes, surfaces, and relationships you see. No praise words.",
    "",
    "## Layout",
    "How the frame is divided, aligned, cropped, and spaced.",
    "",
    "## Type",
    "Scale, weight, case, and how type sits. If words are illegible, describe the type rather than guessing the copy.",
    "",
    "## Color and surface",
    "Palette, contrast, radius, borders, shadows, and depth. Name a shadow or a pill only if it is actually there.",
    "",
    "## What is incidental",
    "Content, names, and subject matter that should not become taste rules.",
    "",
    "Be concrete. “Fully rounded pills in a loose row” is useful. “Modern and clean” is not.",
    "Do not invent a brand, audience, or purpose. Do not give advice.",
  ].join("\n")
  return complete(resolved, prompt, { mediaType, dataBase64 }, 1400, "image reading")
}

async function fuse(resolved: Resolved, body: Record<string, unknown>): Promise<string> {
  const analyses = Array.isArray(body.analyses) ? body.analyses : []
  const marks = Array.isArray(body.marks) ? body.marks.filter((mark) => typeof mark === "string") : []
  const mediaType = stringField(body, "mediaType") || "image/jpeg"
  const dataBase64 = stringField(body, "dataBase64")
  if (!dataBase64) throw new Error("The image was missing.")
  if (analyses.length < 2) throw new Error("Fusion needs the two raw vision notes.")
  const sections = analyses.map((item, index) => {
    const text = item && typeof item === "object" && "text" in item && typeof item.text === "string" ? item.text : ""
    return `Analysis ${index + 1}:\n---\n${text}\n---`
  })
  const prompt = [
    "Fuse the two anonymized visual analyses of this one reference into a single canonical note.",
    "The analyses are peer evidence. Do not guess which model wrote which one.",
    "Look at the image again and keep only what is visible.",
    "Author marks are extra constraints from the person who saved the image. Prefer a mark when it conflicts with a generic observation. Do not drop the rest of the analyses.",
    "Write transferable visual attributes: layout, type, color, surfaces, shadows, borders, density, and hierarchy.",
    "Do not write a skill file. Do not include image bytes, base64, or a data URI.",
    "",
    `File name: ${stringField(body, "name") || "reference"}`,
    `Dimensions: ${numberField(body, "width") || "unknown"}×${numberField(body, "height") || "unknown"}`,
    "",
    ...sections,
    "",
    "Author marks:",
    marks.length ? marks.map((mark, index) => `${index + 1}. ${mark}`).join("\n") : "None.",
  ].join("\n")
  return complete(resolved, prompt, { mediaType, dataBase64 }, 4096, "note fusion")
}

async function skill(resolved: Resolved, body: Record<string, unknown>): Promise<string> {
  const notes = stringField(body, "notes")
  const mode = stringField(body, "mode") || "rules"
  if (!notes.trim()) throw new Error("Add a source before exporting a skill.")
  if (mode === "skill") return writeSkill(resolved, notes)
  if (mode === "merge") return mergeRules(resolved, notes)
  return extractRules(resolved, notes)
}

const SKILL_SECTIONS = SKILL_HEADINGS.map((heading) => `## ${heading}`).join("\n")

async function extractRules(resolved: Resolved, notes: string): Promise<string> {
  const prompt = [
    "Extract concrete visual production rules from these fused reference notes.",
    "The notes already describe one slice of a source library. Do not paste the notes back.",
    "Write imperative rules a generator can follow. Keep specific constraints. Drop empty praise.",
    "Do not include image bytes, base64, data URIs, or file attachments.",
    "No YAML frontmatter.",
    "",
    "Notes:",
    "",
    notes.slice(0, 24_000),
  ].join("\n")
  return complete(resolved, prompt, null, 4000, "rule extraction")
}

async function mergeRules(resolved: Resolved, notes: string): Promise<string> {
  const prompt = [
    "Merge these rule drafts into one visual rule set.",
    "The drafts already cover the sources in this library. Keep a constraint that appears in any draft unless a more specific one contradicts it.",
    "Do not flatten the library down to the newest draft. Do not paste the drafts unchanged.",
    "Do not include image bytes, base64, or data URIs.",
    "No YAML frontmatter.",
    "",
    "Rule drafts:",
    "",
    notes.slice(0, 80_000),
  ].join("\n")
  return complete(resolved, prompt, null, 5000, "rule merge")
}

async function writeSkill(resolved: Resolved, notes: string): Promise<string> {
  const prompt = [
    "Turn this visual rule set into a skill file named taste.",
    "The rule set was distilled from the full source library. Preserve its specific constraints.",
    "Use imperative prose. Do not use empty praise as a rule.",
    "Do not include image bytes, base64, data URIs, or markdown image embeds.",
    "Frontmatter may contain only name and description.",
    "The description must say to use this skill whenever asked to build, design, restyle, or review a website, UI, screen, component, or visual design.",
    "A fixed floor-rules block is inserted by code as the first content of ## Non-negotiable defaults. Do not write that block, do not restate it, and do not wrap it in comments.",
    "Write image-derived rules that stay consistent with the floor: specific px values on the 4px steps 4, 8, 12, 16, 24, 32, 48, and 64; specific values for the tokens bg, surface, border, text, text-muted, accent, success, warning, and danger; and font choices for the sans, serif, and mono roles.",
    "Image-derived rules may tighten or specialize the floor. They must not remove or contradict it.",
    "The floor text, for your awareness only, is:",
    FLOOR_RULES,
    "Use these headings exactly, in this order, and no others:",
    "",
    SKILL_SECTIONS,
    "",
    "Output:",
    "",
    "---",
    'name: "taste"',
    "description: one sentence",
    "---",
    "",
    "# Taste",
    "",
    SKILL_SECTIONS,
    "",
    "Rule set:",
    "",
    notes.slice(0, 80_000),
  ].join("\n")
  return complete(resolved, prompt, null, 6000, "the skill write")
}

function visionStatus(env: Env, input: {
  provider?: string
  model?: string
  key?: string
  analysisModels?: string
  ruleModel?: string
  skillModel?: string
}) {
  const parsed = analysisModelList(input.analysisModels || env.ANALYSIS_MODELS)
  const keys = envKeys(env)
  const models = parsed.models.map((model) => {
    const access = resolveModelAccess({
      model,
      requestKey: input.key,
      requestProvider: input.provider,
      env: keys,
    })
    return access.ok
      ? { model, ok: true, detail: null }
      : { model, ok: false, detail: access.error }
  })
  const synthesis = namedModel(input.model, namedModel(env.SYNTHESIS_MODEL, DEFAULT_SYNTHESIS_MODEL))
  const rule = namedModel(input.ruleModel, namedModel(env.RULE_MODEL, DEFAULT_RULE_MODEL))
  const skill = namedModel(input.skillModel, namedModel(env.SKILL_MODEL, DEFAULT_SKILL_MODEL))
  const missing = models.filter((model) => !model.ok).map((model) => model.detail || model.model)
  if (parsed.error) missing.unshift(parsed.error)
  for (const model of [synthesis, rule, skill]) {
    const access = resolveModelAccess({
      model,
      requestKey: input.key,
      requestProvider: input.provider,
      env: keys,
    })
    if (!access.ok) missing.push(access.error)
  }
  const first = models.find((model) => model.ok)
  const access = first
    ? resolveModelAccess({ model: first.model, requestKey: input.key, requestProvider: input.provider, env: keys })
    : null
  return {
    configured: missing.length === 0 && models.length >= 2 && models.every((model) => model.ok),
    provider: access && access.ok ? access.provider : null,
    model: synthesis,
    source: access && access.ok ? access.source : null,
    models,
    error: missing[0] ?? null,
  }
}

function envKeys(env: Env) {
  return {
    openrouter: env.OPENROUTER_API_KEY,
    openai: env.OPENAI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
  }
}

async function complete(
  resolved: Resolved,
  prompt: string,
  image: { mediaType: string; dataBase64: string } | null,
  maxTokens: number,
  step: string,
): Promise<string> {
  try {
    if (resolved.provider === "anthropic") return await completeAnthropic(resolved, prompt, image, maxTokens)
    return await completeOpenAI(resolved, prompt, image, maxTokens)
  } catch (error) {
    if (isTimeoutError(error)) throw new Error(`The model took too long on ${step}. Try again.`)
    throw error
  }
}

async function completeOpenAI(
  resolved: Resolved,
  prompt: string,
  image: { mediaType: string; dataBase64: string } | null,
  maxTokens: number,
): Promise<string> {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }]
  if (image) {
    content.push({
      type: "image_url",
      image_url: { url: `data:${image.mediaType};base64,${image.dataBase64}` },
    })
  }
  const endpoint =
    resolved.provider === "openrouter"
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "https://api.openai.com/v1/chat/completions"
  const headers: Record<string, string> = {
    authorization: `Bearer ${resolved.key}`,
    "content-type": "application/json",
  }
  if (resolved.provider === "openrouter") {
    headers["http-referer"] = "http://localhost:5173"
    headers["x-title"] = "TasteSkills"
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: resolved.model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>
  }
  if (!response.ok) {
    throw new Error(payload.error?.message || `The model request failed (${response.status}).`)
  }
  const message = payload.choices?.[0]?.message?.content
  if (typeof message === "string") return message.trim()
  if (Array.isArray(message)) return message.map((part) => part.text || "").join("\n").trim()
  throw new Error("The model returned no text.")
}

async function completeAnthropic(
  resolved: Resolved,
  prompt: string,
  image: { mediaType: string; dataBase64: string } | null,
  maxTokens: number,
): Promise<string> {
  const content: Array<Record<string, unknown>> = []
  if (image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: image.mediaType, data: image.dataBase64 },
    })
  }
  content.push({ type: "text", text: prompt })
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": resolved.key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: resolved.model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  })
  const payload = (await response.json()) as {
    error?: { message?: string }
    content?: Array<{ text?: string }>
  }
  if (!response.ok) {
    throw new Error(payload.error?.message || `The model request failed (${response.status}).`)
  }
  const text = payload.content?.map((part) => part.text || "").join("\n").trim()
  if (!text) throw new Error("The model returned no text.")
  return text
}

function envKey(env: Env, provider: ProviderName): string | undefined {
  const name =
    provider === "openrouter"
      ? "OPENROUTER_API_KEY"
      : provider === "openai"
        ? "OPENAI_API_KEY"
        : "ANTHROPIC_API_KEY"
  const value = env[name]?.trim()
  return value || undefined
}

function isProvider(value: string | undefined): value is ProviderName {
  return value === "openrouter" || value === "openai" || value === "anthropic"
}

function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key]
  return typeof value === "string" ? value : ""
}

function numberField(body: Record<string, unknown>, key: string): number {
  const value = body[key]
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

function readBody(req: IncomingMessage, limit = 14_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error("That image is too large to read."))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    req.on("error", reject)
  })
}

function send(res: ServerResponse, status: number, payload: unknown) {
  if (res.headersSent || res.writableEnded) return
  res.statusCode = status
  res.setHeader("content-type", "application/json")
  res.end(JSON.stringify(payload))
}
