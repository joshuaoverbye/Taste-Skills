export type Box = {
  x: number
  y: number
  w: number
  h: number
}

export type Mark = {
  id: string
  box: Box | null
  text: string
  createdAt: number
}

export type ReadingSource = "model" | "measured"

export type ImageRecord = {
  id: string
  name: string
  type: string
  width: number
  height: number
  createdAt: number
  blob: Blob
  status: "reading" | "ready" | "error"
  error?: string
  summary: string
  reading: string
  readingSource: ReadingSource | null
  marks: Mark[]
}

export type Draft = {
  id: string
  box: Box | null
  text: string
  isNew: boolean
}

export type ProviderName = "openrouter" | "openai" | "anthropic"

export type Settings = {
  provider: "auto" | ProviderName
  model: string
  apiKey: string
  rememberKey: boolean
}

export type VisionInfo = {
  configured: boolean
  provider: ProviderName | null
  model: string | null
  source: "environment" | "request" | null
}

export const DEFAULT_SETTINGS: Settings = {
  provider: "auto",
  model: "",
  apiKey: "",
  rememberKey: false,
}
