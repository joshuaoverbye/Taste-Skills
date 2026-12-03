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

export type ModelNote = {
  model: string
  text: string
  createdAt: number
}

export type ImageRecord = {
  id: string
  name: string
  basename: string
  storageKey: string
  type: string
  bytes: number
  sha256: string
  width: number
  height: number
  isDuplicate: boolean
  duplicateOf: string | null
  rawNotes: ModelNote[]
  fusedNote: string | null
  fusedAt: number | null
  createdAt: number
  updatedAt?: number
  blob?: Blob
  thumb?: Blob
  status: "reading" | "ready" | "error"
  error?: string
  summary: string
  reading: string
  readingSource: ReadingSource | null
  marks: Mark[]
  archived?: boolean
  archivedAt?: number
}

export type RuleChunkCache = {
  id: string
  key: string
  text: string
}

export type LibraryImageRef = {
  id: string
  name: string
}

export type SkillSource = "model" | "compiled"

export type SkillVersion = {
  number: number
  createdAt: number
  imageCount: number
  images: LibraryImageRef[]
  added: LibraryImageRef[]
  removed: LibraryImageRef[]
  markdown: string
  source: SkillSource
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
  analysisModels: string
  synthesisModel: string
  ruleModel: string
  skillModel: string
}

export type VisionModelStatus = {
  model: string
  ok: boolean
  detail: string | null
}

export type VisionInfo = {
  configured: boolean
  provider: ProviderName | null
  model: string | null
  source: "environment" | "request" | null
  models: VisionModelStatus[]
  error: string | null
}

export const DEFAULT_SETTINGS: Settings = {
  provider: "auto",
  model: "",
  apiKey: "",
  rememberKey: false,
  analysisModels: "",
  synthesisModel: "",
  ruleModel: "",
  skillModel: "",
}
