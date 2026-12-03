export function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const name = "name" in error ? String(error.name) : ""
  const message = "message" in error ? String(error.message) : ""
  return name === "TimeoutError" || name === "AbortError" || isTimeoutMessage(message)
}

export function isTimeoutMessage(message: string): boolean {
  return /took too long|timed out|timeout|FUNCTION_INVOCATION_FAILED|\b504\b/i.test(message)
}

export function skillFailureMessage(status: number, body: string, step: string): string {
  let payload: { error?: string } | null = null
  try {
    const parsed = JSON.parse(body) as { error?: string }
    payload = parsed && typeof parsed === "object" ? parsed : null
  } catch {
    payload = null
  }
  if (payload?.error?.trim() && !isTimeoutMessage(payload.error)) return payload.error.trim()
  if (status === 504 || isTimeoutMessage(payload?.error ?? "") || isTimeoutMessage(body)) {
    return `The model took too long on ${step}. Try again.`
  }
  return `The skill could not be written during ${step}.`
}

export async function withOneRetry<T>(step: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!isTimeoutError(error)) throw error
    try {
      return await run()
    } catch (again) {
      if (isTimeoutError(again)) throw new Error(`The model took too long on ${step}. Try again.`)
      throw again
    }
  }
}
