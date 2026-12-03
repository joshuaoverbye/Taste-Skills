import { Readable } from "node:stream"
import handler from "../api/[...path].js"

const vision = await invoke({ method: "GET", url: "/api/vision" })
assert(vision.status === 200, `GET /api/vision status ${vision.status}: ${vision.body}`)
const visionJson = JSON.parse(vision.body)
assert(visionJson && typeof visionJson.configured === "boolean", "GET /api/vision did not return JSON")
assert(vision.headers["content-type"]?.includes("application/json"), "GET /api/vision content-type")

const analyze = await invoke({
  method: "POST",
  url: "/api/analyze",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "openai/gpt-5.5", name: "x", width: 1, height: 1, mediaType: "image/jpeg", dataBase64: "aa" }),
})
assert(analyze.status === 400, `POST /api/analyze status ${analyze.status}: ${analyze.body}`)
const analyzeJson = JSON.parse(analyze.body)
assert(typeof analyzeJson.error === "string" && analyzeJson.error.length > 0, "POST /api/analyze missing JSON error")

console.log("api bundle checks passed")

function invoke({ method, url, headers = {}, body = "" }) {
  const req = Readable.from(body ? [Buffer.from(body)] : [])
  req.method = method
  req.url = url
  req.headers = headers
  let status = 200
  const chunks = []
  const res = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader() {},
    end(data) {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)))
      status = res.statusCode
      this.writableEnded = true
      this.headersSent = true
    },
    get headers() {
      return { "content-type": "application/json" }
    },
  }
  return handler(req, res).then(() => ({
    status,
    body: Buffer.concat(chunks).toString("utf8"),
    headers: { "content-type": "application/json" },
  }))
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
