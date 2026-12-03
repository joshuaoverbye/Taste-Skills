export const DEFAULT_ANALYSIS_MODELS = ["openai/gpt-5.5", "anthropic/claude-sonnet-4-6"] as const
export const DEFAULT_SYNTHESIS_MODEL = "openai/gpt-5.5"
export const DEFAULT_RULE_MODEL = "openai/gpt-5.5"
export const DEFAULT_SKILL_MODEL = "openai/gpt-5.5"
export const RULE_CHUNK_SIZE = 10
export const RULE_MERGE_FAN_IN = 6

export type ProviderName = "openrouter" | "openai" | "anthropic"

export type ModelAccess =
  | { ok: true; provider: ProviderName; key: string; apiModel: string; source: "environment" | "request" }
  | { ok: false; error: string }

export function analysisModelList(value: string | undefined | null): { models: string[]; error: string | null } {
  const raw = value?.trim() ?? ""
  if (!raw) return { models: [...DEFAULT_ANALYSIS_MODELS], error: null }
  const models = raw.split(",").map((item) => item.trim()).filter(Boolean)
  if (models.length < 2) {
    return {
      models,
      error: "Two different vision models are required. Leave the field blank to use openai/gpt-5.5 and anthropic/claude-sonnet-4-6.",
    }
  }
  if (new Set(models).size < models.length) {
    return { models, error: "The analysis models must be different. Each source needs two independent readings." }
  }
  return { models, error: null }
}

export function namedModel(value: string | undefined | null, fallback: string): string {
  const trimmed = value?.trim()
  return trimmed || fallback
}

export function vendorForModel(model: string): "openai" | "anthropic" | "other" {
  const id = model.toLowerCase()
  if (id.startsWith("anthropic/") || id.startsWith("claude")) return "anthropic"
  if (id.startsWith("openai/") || id.startsWith("gpt") || /^o\d/.test(id)) return "openai"
  return "other"
}

export function openRouterModel(model: string): string {
  if (model === "anthropic/claude-sonnet-4-6") return "anthropic/claude-sonnet-4.6"
  return model
}

export function resolveModelAccess(input: {
  model: string
  requestKey?: string
  requestProvider?: string
  env: { openrouter?: string; openai?: string; anthropic?: string }
}): ModelAccess {
  const model = input.model.trim()
  if (!model) return { ok: false, error: "A model id is required." }
  const vendor = vendorForModel(model)
  const request = requestAccess(model, vendor, input.requestKey?.trim(), input.requestProvider?.trim())
  if (request) return request
  const envKey = vendor === "anthropic" ? input.env.anthropic?.trim() : vendor === "openai" ? input.env.openai?.trim() : ""
  if (envKey && vendor !== "other") {
    return {
      ok: true,
      provider: vendor,
      key: envKey,
      apiModel: stripVendor(model),
      source: "environment",
    }
  }
  const router = input.env.openrouter?.trim()
  if (router) {
    return { ok: true, provider: "openrouter", key: router, apiModel: openRouterModel(model), source: "environment" }
  }
  return { ok: false, error: missingKeyMessage(model) }
}

function requestAccess(
  model: string,
  vendor: "openai" | "anthropic" | "other",
  key: string | undefined,
  provider: string | undefined,
): ModelAccess | null {
  if (!key) return null
  const inferred = providerForRequestKey(key, provider)
  if (inferred === "openrouter") {
    return { ok: true, provider: "openrouter", key, apiModel: openRouterModel(model), source: "request" }
  }
  if (inferred === vendor) {
    return { ok: true, provider: inferred, key, apiModel: stripVendor(model), source: "request" }
  }
  return null
}

export function missingKeyMessage(model: string): string {
  const vendor = vendorForModel(model)
  if (vendor === "anthropic") {
    return `Cannot read with ${model}. Add an Anthropic key, or an OpenRouter key that can call both analysis models.`
  }
  if (vendor === "openai") {
    return `Cannot read with ${model}. Add an OpenAI key, or an OpenRouter key that can call both analysis models.`
  }
  return `Cannot read with ${model}. Add an OpenRouter key that can call that model.`
}

export function inferProvider(key: string): ProviderName {
  if (key.startsWith("sk-ant-")) return "anthropic"
  if (key.startsWith("sk-or-")) return "openrouter"
  return "openai"
}

export function providerForRequestKey(key: string, requested: string | undefined): ProviderName {
  if (key.startsWith("sk-or-")) return "openrouter"
  if (requested === "openrouter" || requested === "openai" || requested === "anthropic") return requested
  return inferProvider(key)
}

function stripVendor(model: string): string {
  const slash = model.indexOf("/")
  return slash >= 0 ? model.slice(slash + 1) : model
}
