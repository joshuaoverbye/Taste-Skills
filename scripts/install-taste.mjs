#!/usr/bin/env node
import { access, copyFile, mkdir } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, "../skills/taste/SKILL.md")
const targetRoot = resolve(process.argv[2] || process.cwd())
const dest = resolve(targetRoot, ".cursor/skills/taste/SKILL.md")

try {
  await access(source)
} catch {
  console.error(`No exported skill at ${source}. Export from TasteSkills first. There is no stand-in file.`)
  process.exit(1)
}

await mkdir(dirname(dest), { recursive: true })
await copyFile(source, dest)
console.log(`Installed ${source}\n  to ${dest}`)
