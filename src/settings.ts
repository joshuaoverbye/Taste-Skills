import { DEFAULT_SETTINGS, type Settings } from "./types"

const LOCAL_KEY = "marked.settings"
const SESSION_KEY = "marked.settings.session"

export function loadSettings(): Settings {
  const stored = read(localStorage, LOCAL_KEY) ?? read(sessionStorage, SESSION_KEY)
  if (!stored) return DEFAULT_SETTINGS
  return {
    provider: stored.provider ?? "auto",
    model: stored.model ?? "",
    apiKey: stored.apiKey ?? "",
    rememberKey: Boolean(stored.rememberKey),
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
