# TasteSkills

Joshua’s personal design-taste system. The grid is a living source library: it starts empty, and it only grows when you add your own images. Each export distills the **whole** library into one `SKILL.md`. The image files stay in this browser. They are not embedded in the skill.

## Evolution loop

The loop lives in this app.

1. **Add sources.** The thumbnail grid in `src/components/Board.tsx` starts empty. Drop, paste, or use the add tile. `src/App.tsx` appends every file to IndexedDB (`tasteskills`). Nothing is seeded, and a new file never replaces an older one. The cap is 200. Archive is the deliberate way to leave a source out of the next export.
2. **Index.** Each source stores its basename, mime type, byte size, dimensions, sha256, and a stable blob key (`idb://tasteskills/blobs/<id>`). A repeated sha256 is kept and flagged as a duplicate instead of being deleted.
3. **Analyze.** Two vision models read each new source. The defaults are `openai/gpt-5.5` and `anthropic/claude-sonnet-4-6` (`ANALYSIS_MODELS`, or the Vision settings). Raw notes are cached on the record. A missing key stops with a clear error. It does not skip a model or invent a skill.
4. **Fuse.** The two notes and your marks become one fused note (`/api/fuse`). Marks are extra input. Changing a mark clears the fused note so the next export fuses it again. Cached notes are reused, so a new image is the only one that needs analysis.
5. **Chunk and merge.** Fused notes are split into rule chunks of 10, then merged with fan-in 6, then written as `SKILL.md` (`src/exportSkill.ts`, `src/chunking.ts`, `/api/skill`). Unchanged chunks are reused. The merge always runs across the full library.
6. **Export.** **Export Skill** stays pinned in the header. Every successful export is a numbered version (time, source count, sources added since the last export, and a text diff of the rules). The dev server writes `skills/taste/SKILL.md` and `skills/taste/versions/v0001.md`. If the pipeline fails, or a key is missing, the export shows the error and does not write a stand-in skill.
7. **Install.** From the project you want to design in, with TasteSkills running:

```bash
mkdir -p .cursor/skills/taste && curl -fsSL http://127.0.0.1:5173/api/taste/latest -o .cursor/skills/taste/SKILL.md
```

Or, after an export has written the file:

```bash
node scripts/install-taste.mjs /path/to/your/project
```

The canonical path is `.cursor/skills/taste/SKILL.md`. The description tells an agent to apply the skill when asked to build a website, UI, or visual design. The file’s frontmatter is only `name` and `description`. The body uses Taste’s section headings: Use this skill when; Core directive; Non-negotiable defaults; Typography; Color; Surfaces, shadows, and borders; Layout, spacing, and density; Details, states, and components; Content neutrality; Forbidden shortcuts; Generation checklist. Every export also gets a fixed floor-rules block, written by code, as the first content of Non-negotiable defaults. It covers the 4px spacing scale, three type roles, text color, and the token names bg, surface, border, text, text-muted, accent, success, warning, and danger. Image-derived rules may tighten that floor. They do not replace it.

## Develop

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `OPENROUTER_API_KEY`, or both `OPENAI_API_KEY` and `ANTHROPIC_API_KEY`, so both analysis models can run. A key typed in Vision is sent with each request. A key that starts with `sk-or-` is always OpenRouter, even if the Provider menu says otherwise. On OpenRouter, `anthropic/claude-sonnet-4-6` is sent as `anthropic/claude-sonnet-4.6`. Direct Anthropic still uses `claude-sonnet-4-6`.

The hosted site serves the same `/api/*` routes as `npm run dev`. `scripts/bundle-api.mjs` writes `api/[...path].js` so Vercel can load it as one ESM file. No Vercel env vars are required if the key is typed in Vision. Optional env keys above still work. The function `maxDuration` is 300 seconds, the Hobby limit on Fluid Compute. Each model call stops itself at 240 seconds and returns a JSON timeout so the platform does not kill the function. The browser retries that step once. Finished rule chunks stay cached, so a retry does not redo them. Writing `skills/taste/SKILL.md` is skipped on the read-only host; Download and Copy still work. Images are resized to a JPEG before they are sent so they stay under the 4.5MB request limit.

Optional env: `ANALYSIS_MODELS`, `SYNTHESIS_MODEL`, `RULE_MODEL`, `SKILL_MODEL`.

```bash
npm run check
npm run build
```

## Library

- A fresh profile has zero sources. Existing IndexedDB data, including a library saved earlier under the `marked` database, is copied across and is not rewritten with samples.
- Append-only. Archive and permanent delete are explicit.
- The grid shows thumbnails. The full image loads when you open a tile.
- Duplicates stay visible and are excluded from the rule corpus so the same pixels are not distilled twice.
