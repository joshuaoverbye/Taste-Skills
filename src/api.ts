import type { Settings, VisionInfo } from "./types"

export async function fetchVision(settings: Settings): Promise<VisionInfo> {
  const response = await fetch("/api/vision", { headers: visionHeaders(settings) })
  if (!response.ok) throw new Error(await readError(response, "Could not check the vision key."))
  return (await response.json()) as VisionInfo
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

export async function writeSkill(settings: Settings, notes: string, skillName: string): Promise<string> {
  const response = await fetch("/api/skill", {
    method: "POST",
    headers: { "content-type": "application/json", ...visionHeaders(settings) },
    body: JSON.stringify({ notes, skillName }),
  })
  if (!response.ok) throw new Error(await readError(response, "The skill could not be written."))
  const payload = (await response.json()) as { skill?: string }
  if (!payload.skill?.trim()) throw new Error("The model returned an empty skill.")
  return payload.skill.trim()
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
    return { mediaType: "image/jpeg", dataBase64: await blobToBase64(jpeg) }
  } finally {
    bitmap.close()
  }
}

function visionHeaders(settings: Settings): HeadersInit {
  const headers: Record<string, string> = {}
  if (settings.provider !== "auto") headers["x-provider"] = settings.provider
  if (settings.model.trim()) headers["x-model"] = settings.model.trim()
  if (settings.apiKey.trim()) headers["x-api-key"] = settings.apiKey.trim()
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
