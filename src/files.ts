const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
}

export function acceptedType(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
  if (ext === "heic" || ext === "heif" || file.type === "image/heic" || file.type === "image/heif") {
    return null
  }
  if (TYPES[ext]) return TYPES[ext]
  if (file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/webp" || file.type === "image/gif") {
    return file.type
  }
  return null
}
