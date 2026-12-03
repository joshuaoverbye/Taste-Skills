---
name: marked
description: Project skill scaffold for Marked. Replace with the skill written from your marked references before treating this as design guidance.
---

# marked

## Status

This file is the Project skill that Marked always loads in the product (header → **Skill**). It ships with every staging deploy so the skill has a permanent home at `/skills/project/SKILL.md`.

**No design rules live here yet.** Do not invent visual grammar in this scaffold.

## What you must provide

Paste or commit the real `SKILL.md` produced from your marked-up references. Valid sources, in order of preference:

1. **Write skill** in Marked (local or wherever `/api/skill` is available) after your images have readings and marks — then download `SKILL.md`.
2. An export you already made for Claude/Cursor from those same marks.
3. Upload that markdown via **Replace skill** in the Skill view (saves in this browser), then copy the same text into this repo file so every staging visitor gets it.

## After you replace this file

1. Replace the entire contents of `public/skills/project/SKILL.md` with your real skill (keep valid YAML frontmatter: `name`, `description`).
2. Commit, open or merge the PR, and confirm the Vercel deploy for `marked` / `marked-tau.vercel.app`.
3. Open staging → **Skill** — the Project skill should render without needing Write skill again.

## Sections the written skill should include

When Marked writes a skill it uses roughly: Use this skill when · Core directive · Visual grammar · Composition and layout · Typography · Color, surface, and depth · What to leave incidental · Forbidden shortcuts. Keep whatever structure your export already has; do not invent rules to fill gaps.
