import { mkdir, readFile, writeFile } from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import path from "node:path"

type ImageRef = { id: string; name: string }

type VersionEntry = {
  number: number
  createdAt: number
  imageCount: number
  images: ImageRef[]
  added: ImageRef[]
  removed: ImageRef[]
  source: "model" | "compiled"
  file: string
}

const DIR = path.resolve(process.cwd(), "skills/taste")
const VERSIONS = path.join(DIR, "versions")
const LATEST = path.join(DIR, "SKILL.md")
const INDEX = path.join(VERSIONS, "index.json")

export async function handleTaste(req: IncomingMessage, res: ServerResponse, url: string): Promise<boolean> {
  if (req.method === "GET" && url === "/api/taste/latest") {
    await sendFile(res, LATEST)
    return true
  }

  if (req.method === "GET" && url === "/api/taste/versions") {
    const versions = await readIndex()
    send(res, 200, { versions })
    return true
  }

  const versionMatch = url.match(/^\/api\/taste\/versions\/v0*(\d+)$/)
  if (req.method === "GET" && versionMatch) {
    const number = Number(versionMatch[1])
    const file = path.join(VERSIONS, filenameFor(number))
    if (!file.startsWith(VERSIONS)) {
      send(res, 400, { error: "Unknown version." })
      return true
    }
    await sendFile(res, file)
    return true
  }

  if (req.method === "POST" && url === "/api/taste/save") {
    const body = JSON.parse(await readBody(req)) as Record<string, unknown>
    const number = numberField(body, "number")
    const markdown = stringField(body, "markdown")
    if (!Number.isInteger(number) || number < 1 || number > 100_000) {
      send(res, 400, { error: "The version number is not valid." })
      return true
    }
    if (!markdown.trim()) {
      send(res, 400, { error: "The skill was empty." })
      return true
    }
    const entry: VersionEntry = {
      number,
      createdAt: numberField(body, "createdAt") || Date.now(),
      imageCount: numberField(body, "imageCount"),
      images: refs(body.images),
      added: refs(body.added),
      removed: refs(body.removed),
      source: body.source === "model" ? "model" : "compiled",
      file: filenameFor(number),
    }
    const text = markdown.endsWith("\n") ? markdown : `${markdown}\n`
    try {
      await mkdir(VERSIONS, { recursive: true })
      await writeFile(path.join(VERSIONS, entry.file), text, "utf8")
      await writeFile(LATEST, text, "utf8")
      const index = await readIndex()
      const next = [...index.filter((item) => item.number !== number), entry].sort((a, b) => a.number - b.number)
      await writeFile(INDEX, `${JSON.stringify(next, null, 2)}\n`, "utf8")
      send(res, 200, { ok: true, saved: true, path: "skills/taste/SKILL.md", file: entry.file })
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : ""
      send(res, 200, {
        ok: true,
        saved: false,
        reason:
          code === "EROFS" || code === "EACCES" || code === "EPERM" || process.env.VERCEL
            ? "This host cannot write skills/taste/SKILL.md. The skill stays in this browser. Use Download or Copy."
            : error instanceof Error
              ? error.message
              : "The skill file could not be written.",
      })
    }
    return true
  }

  if (url.startsWith("/api/taste")) {
    send(res, 404, { error: "Not found." })
    return true
  }
  return false
}

async function sendFile(res: ServerResponse, file: string) {
  try {
    const text = await readFile(file, "utf8")
    if (res.headersSent || res.writableEnded) return
    res.statusCode = 200
    res.setHeader("content-type", "text/markdown; charset=utf-8")
    res.setHeader("cache-control", "no-store")
    res.end(text)
  } catch {
    send(res, 404, { error: "No skill has been exported yet." })
  }
}

async function readIndex(): Promise<VersionEntry[]> {
  try {
    const raw = await readFile(INDEX, "utf8")
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item === "object" && typeof item.number === "number") as VersionEntry[]
  } catch {
    return []
  }
}

function filenameFor(number: number): string {
  return `v${String(number).padStart(4, "0")}.md`
}

function refs(value: unknown): ImageRef[] {
  if (!Array.isArray(value)) return []
  const out: ImageRef[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const record = item as { id?: unknown; name?: unknown }
    const id = typeof record.id === "string" ? record.id.slice(0, 80) : ""
    const name = typeof record.name === "string" ? record.name.slice(0, 180) : ""
    if (!id || !name) continue
    out.push({ id, name })
    if (out.length >= 400) break
  }
  return out
}

function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key]
  return typeof value === "string" ? value : ""
}

function numberField(body: Record<string, unknown>, key: string): number {
  const value = body[key]
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

function readBody(req: IncomingMessage, limit = 2_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error("That export is too large to save."))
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
