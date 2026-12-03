import { analysisModelList, namedModel, DEFAULT_RULE_MODEL, DEFAULT_SKILL_MODEL } from "./models"
import { skillFailureMessage, withOneRetry } from "./retryStep"
import type { Settings, VisionInfo } from "./types"
import { HOSTED_API_MESSAGE, visionFailureMessage } from "./visionError"

export { HOSTED_API_MESSAGE, visionFailureMessage }

export async function fetchVision(settings: Settings): Promise<VisionInfo> {
  const response = await fetch("/api/vision", { headers: visionHeaders(settings) })
  const body = await response.text()
  if (!response.ok) throw new Error(visionFailureMessage(response.status, body))
  try {
    return JSON.parse(body) as VisionInfo
  } catch {
    throw new Error(HOSTED_API_MESSAGE)
  }
}

export async function analyzeImage(
  settings: Settings,
  image: { model: string; name: string; width: number; height: number; mediaType: string; dataBase64: string },
): Promise<string> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", ...visionHeaders(settings) },
    body: JSON.stringify(image),
  })
  if (!response.ok) throw new Error(await readError(response, `The reading from ${image.model} failed.`))
  const payload = (await response.json()) as { reading?: string }
  if (!payload.reading?.trim()) throw new Error(`${image.model} returned an empty reading.`)
  return payload.reading.trim()
}

export async function fuseNotes(
  settings: Settings,
  body: {
    model: string
    name: string
    width: number
    height: number
    mediaType: string
    dataBase64: string
    analyses: Array<{ model: string; text: string }>
    marks: string[]
  },
): Promise<string> {
  const response = await fetch("/api/fuse", {
    method: "POST",
    headers: { "content-type": "application/json", ...visionHeaders(settings) },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(await readError(response, "The notes could not be fused."))
  const payload = (await response.json()) as { note?: string }
  if (!payload.note?.trim()) throw new Error("Fusion returned an empty note.")
  return payload.note.trim()
}

export async function describeImage(
  settings: Settings,
  image: { name: string; width: number; height: number; mediaType: string; dataBase64: string },
): Promise<string> {
  const response = await fetch("/api/describe", {
    method: "POST",
    headers: { "content-type": "application/json", ...visionHeaders(settings) },
    body: JSON.stringify(image),
  })
  if (!response.ok) throw new Error(await readError(response, "The reading failed."))
  const payload = (await response.json()) as { reading?: string }
  if (!payload.reading?.trim()) throw new Error("The model returned an empty reading.")
  return payload.reading.trim()
}

export async function writeSkill(
  settings: Settings,
  notes: string,
  mode: "rules" | "merge" | "skill",
  model?: string,
  step?: string,
): Promise<string> {
  const label = step || (mode === "rules" ? "rule extraction" : mode === "merge" ? "rule merge" : "the skill write")
  return withOneRetry(label, () => writeSkillOnce(settings, notes, mode, model, label))
}

async function writeSkillOnce(
  settings: Settings,
  notes: string,
  mode: "rules" | "merge" | "skill",
  model: string | undefined,
  step: string,
): Promise<string> {
  const response = await fetch("/api/skill", {
    method: "POST",
    headers: { "content-type": "application/json", ...visionHeaders(settings) },
    body: JSON.stringify({
      notes,
      skillName: "taste",
      mode,
      model: model || (mode === "skill" ? namedModel(settings.skillModel, DEFAULT_SKILL_MODEL) : namedModel(settings.ruleModel, DEFAULT_RULE_MODEL)),
    }),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(skillFailureMessage(response.status, body, step))
  let payload: { skill?: string }
  try {
    payload = JSON.parse(body) as { skill?: string }
  } catch {
    throw new Error(skillFailureMessage(response.status, body, step))
  }
  if (!payload.skill?.trim()) throw new Error("The model returned an empty skill.")
  return payload.skill.trim()
}

export async function saveTasteFile(version: {
  number: number
  createdAt: number
  imageCount: number
  images: { id: string; name: string }[]
  added: { id: string; name: string }[]
  removed: { id: string; name: string }[]
  markdown: string
  source: "model" | "compiled"
}): Promise<{ saved: boolean; reason?: string }> {
  const response = await fetch("/api/taste/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(version),
  })
  const payload = (await response.json().catch(() => ({}))) as { saved?: boolean; reason?: string; error?: string }
  if (!response.ok) throw new Error(payload.error?.trim() || "The skill file could not be saved.")
  return { saved: payload.saved !== false, reason: payload.reason }
}

export async function fetchTasteVersions(): Promise<
  Array<{
    number: number
    createdAt: number
    imageCount: number
    images: { id: string; name: string }[]
    added: { id: string; name: string }[]
    removed: { id: string; name: string }[]
    source: "model" | "compiled"
  }>
> {
  const response = await fetch("/api/taste/versions")
  if (!response.ok) return []
  const payload = (await response.json()) as {
    versions?: Array<{
      number: number
      createdAt: number
      imageCount: number
      images?: { id: string; name: string }[]
      added?: { id: string; name: string }[]
      removed?: { id: string; name: string }[]
      source?: "model" | "compiled"
    }>
  }
  return (payload.versions ?? []).map((version) => ({
    number: version.number,
    createdAt: version.createdAt,
    imageCount: version.imageCount,
    images: version.images ?? [],
    added: version.added ?? [],
    removed: version.removed ?? [],
    source: version.source === "model" ? "model" : "compiled",
  }))
}

export async function fetchTasteMarkdown(number: number): Promise<string | null> {
  const response = await fetch(`/api/taste/versions/v${number}`)
  if (!response.ok) return null
  return response.text()
}

export async function imagePayload(blob: Blob): Promise<{ mediaType: string; dataBase64: string }> {
  const bitmap = await createImageBitmap(blob)
  try {
    const maxEdge = 1568
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Could not prepare the image.")
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Could not prepare the image."))),
        "image/jpeg",
        0.86,
      )
    })
    const dataBase64 = await blobToBase64(jpeg)
    if (dataBase64.length > 3_000_000) {
      throw new Error("That image is still too large to send. The hosted API accepts about 4.5MB per request.")
    }
    return { mediaType: "image/jpeg", dataBase64 }
  } finally {
    bitmap.close()
  }
}

function visionHeaders(settings: Settings): HeadersInit {
  const headers: Record<string, string> = {}
  if (settings.provider !== "auto") headers["x-provider"] = settings.provider
  if (settings.model.trim()) headers["x-model"] = settings.model.trim()
  if (settings.apiKey.trim()) headers["x-api-key"] = settings.apiKey.trim()
  const models = analysisModelList(settings.analysisModels)
  if (!models.error) headers["x-analysis-models"] = models.models.join(",")
  if (settings.synthesisModel.trim()) headers["x-synthesis-model"] = settings.synthesisModel.trim()
  if (settings.ruleModel.trim()) headers["x-rule-model"] = settings.ruleModel.trim()
  if (settings.skillModel.trim()) headers["x-skill-model"] = settings.skillModel.trim()
  return headers
}

async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string }
    return payload.error?.trim() || fallback
  } catch {
    return fallback
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ""
  const step = 0x8000
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step))
  }
  return btoa(binary)
}
