export const HOSTED_API_MESSAGE =
  "The API only runs in the local dev server (npm run dev). Hosted site cannot analyze images."

export function visionFailureMessage(status: number, body: string): string {
  let payload: { error?: string } | null = null
  try {
    const parsed = JSON.parse(body) as { error?: string }
    payload = parsed && typeof parsed === "object" ? parsed : null
  } catch {
    payload = null
  }
  if (status === 404 || payload === null) return HOSTED_API_MESSAGE
  if (payload.error?.trim()) return payload.error.trim()
  return "The vision check failed."
}
