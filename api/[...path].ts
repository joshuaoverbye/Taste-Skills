import type { IncomingMessage, ServerResponse } from "node:http"
import { handleApi } from "../server/vision"

export const maxDuration = 60

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: false,
  },
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const path = apiPath(req.url)
  try {
    await handleApi(req, res, process.env, path)
  } catch (error) {
    if (!res.headersSent) {
      res.statusCode = 500
      res.setHeader("content-type", "application/json")
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Request failed." }))
    }
  }
}

export function apiPath(url: string | undefined): string {
  const raw = (url ?? "").split("?")[0] || "/"
  if (raw.startsWith("/api/")) return raw
  const suffix = raw.replace(/^\//, "")
  return suffix ? `/api/${suffix}` : "/api"
}
