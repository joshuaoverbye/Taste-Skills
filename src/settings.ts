import { DEFAULT_SETTINGS, type Settings } from "./types"

const LOCAL_KEY = "tasteskills.settings"
const SESSION_KEY = "tasteskills.settings.session"
const LEGACY_LOCAL = "marked.settings"
const LEGACY_SESSION = "marked.settings.session"

export function loadSettings(): Settings {
  const current = read(localStorage, LOCAL_KEY) ?? read(sessionStorage, SESSION_KEY)
  if (current) return normalize(current)
  const legacy = read(localStorage, LEGACY_LOCAL) ?? read(sessionStorage, LEGACY_SESSION)
  if (!legacy) return DEFAULT_SETTINGS
  const settings = normalize(legacy)
  saveSettings(settings)
  return settings
}

function normalize(stored: Partial<Settings>): Settings {
  return {
    provider: stored.provider ?? "auto",
    model: stored.model ?? "",
    apiKey: stored.apiKey ?? "",
    rememberKey: Boolean(stored.rememberKey),
    analysisModels: stored.analysisModels ?? "",
    synthesisModel: stored.synthesisModel ?? "",
    ruleModel: stored.ruleModel ?? "",
    skillModel: stored.skillModel ?? "",
  }
}

export function saveSettings(settings: Settings) {
  const persistent: Settings = settings.rememberKey
    ? settings
    : { ...settings, apiKey: "" }
  localStorage.setItem(LOCAL_KEY, JSON.stringify(persistent))
  if (settings.apiKey && !settings.rememberKey) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(settings))
  } else {
    sessionStorage.removeItem(SESSION_KEY)
  }
}

function read(storage: Storage, key: string): Partial<Settings> | null {
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as Partial<Settings>
  } catch {
    return null
  }
}
