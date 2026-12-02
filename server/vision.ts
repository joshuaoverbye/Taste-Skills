import type { IncomingMessage, ServerResponse } from "node:http"

type Env = Record<string, string | undefined>
type ProviderName = "openrouter" | "openai" | "anthropic"

type Resolved = {
  provider: ProviderName
  key: string
  model: string
  source: "environment" | "request"
}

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
  if (req.method === "GET" && url === "/api/vision") {
    const resolved = resolveVision(env, headerConfig(req))
    send(res, 200, {
      configured: Boolean(resolved),
      provider: resolved?.provider ?? null,
      model: resolved?.model ?? null,
      source: resolved?.source ?? null,
    })
    return
  }

  if (req.method === "POST" && (url === "/api/describe" || url === "/api/skill")) {
    const resolved = resolveVision(env, headerConfig(req))
    if (!resolved) {
      send(res, 400, {
        error: "Add an OpenRouter, OpenAI, or Anthropic key to generate a reading.",
      })
      return
    }
    const body = JSON.parse(await readBody(req)) as Record<string, unknown>
    const text =
      url === "/api/describe"
        ? await describe(resolved, body)
        : await skill(resolved, body)
    send(res, 200, url === "/api/describe" ? { reading: text } : { skill: text })
    return
  }

  send(res, 404, { error: "Not found." })
}

function headerConfig(req: IncomingMessage): { provider?: string; model?: string; key?: string } {
  return {
    provider: header(req, "x-provider"),
    model: header(req, "x-model"),
    key: header(req, "x-api-key"),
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
    const provider = (isProvider(requested) ? requested : inferProvider(headerKey)) as ProviderName
    return {
      provider,
      key: headerKey,
      model: modelOverride || DEFAULT_MODELS[provider],
      source: "request",
    }
  }
  const order: ProviderName[] = isProvider(requested)
    ? [requested]
    : ["openrouter", "openai", "anthropic"]
  for (const provider of order) {
    const key = envKey(env, provider)
    if (!key) continue
    return {
      provider,
      key,
      model: modelOverride || DEFAULT_MODELS[provider],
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
  return complete(resolved, prompt, { mediaType, dataBase64 }, 1400)
}

async function skill(resolved: Resolved, body: Record<string, unknown>): Promise<string> {
  const notes = stringField(body, "notes")
  const skillName = stringField(body, "skillName") || "marked"
  if (!notes.trim()) throw new Error("Add at least one reference before writing a skill.")
  const prompt = [
    "Convert these reference notes into a reusable design skill.",
    "Each note has a visual reading and, when present, author emphasis.",
    "Author emphasis is context from the person who chose the reference. It points at the parts they consider most important.",
    "Use it to decide which observations become rules. Keep the rest of the reading when it does not conflict. Do not treat a mark as a replacement for the reading.",
    "",
    "Rules for the skill:",
    "- Imperative and concrete.",
    "- Preserve specific visual constraints from the notes.",
    "- Do not use empty praise such as beautiful, tasteful, premium, or polished as a rule.",
    "- Do not mention images, filenames, authors, marks, models, or this process.",
    `- Use this title: ${skillName}`,
    "",
    "Output markdown with this structure:",
    "",
    "---",
    `name: ${JSON.stringify(skillName)}`,
    "description: one sentence derived from the notes",
    "---",
    "",
    `# ${skillName}`,
    "",
    "## Use this skill when",
    "## Core directive",
    "## Visual grammar",
    "## Composition and layout",
    "## Typography",
    "## Color, surface, and depth",
    "## What to leave incidental",
    "## Forbidden shortcuts",
    "",
    "Reference notes:",
    "",
    notes.slice(0, 100_000),
  ].join("\n")
  return complete(resolved, prompt, null, 4000)
}

async function complete(
  resolved: Resolved,
  prompt: string,
  image: { mediaType: string; dataBase64: string } | null,
  maxTokens: number,
): Promise<string> {
  if (resolved.provider === "anthropic") return completeAnthropic(resolved, prompt, image, maxTokens)
  return completeOpenAI(resolved, prompt, image, maxTokens)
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
    headers["x-title"] = "Marked"
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: resolved.model,
      max_tokens: maxTokens,
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(90_000),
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
    signal: AbortSignal.timeout(90_000),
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

function inferProvider(key: string): ProviderName {
  if (key.startsWith("sk-ant-")) return "anthropic"
  if (key.startsWith("sk-or-")) return "openrouter"
  return "openai"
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
