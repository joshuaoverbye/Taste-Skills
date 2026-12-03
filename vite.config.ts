import { defineConfig, loadEnv, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import type { IncomingMessage, ServerResponse } from "node:http"
import { handleApi } from "./server/vision"

function apiPlugin(mode: string): Plugin {
  const handler = async (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
    const url = req.url?.split("?")[0] ?? ""
    if (!url.startsWith("/api/")) {
      next()
      return
    }
    try {
      const fileEnv = loadEnv(mode, process.cwd(), "")
      await handleApi(req, res, { ...fileEnv, ...process.env }, url)
    } catch (error) {
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader("content-type", "application/json")
        res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Request failed." }))
      }
    }
  }
  return {
    name: "tasteskills-api",
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), apiPlugin(mode)],
  server: { port: 5173 },
}))
