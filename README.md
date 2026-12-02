# Marked

A taste pipeline where each reference keeps a generated visual reading, and you can mark the parts that matter.

Drop in images. Each one gets a reading. Open it, drag over a pill or a shadow, and say what should count. Those notes stay with the reading and are included when a skill is written.

```bash
npm install
cp .env.example .env.local   # optional vision key
npm run dev
```

Set `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`. Without a key, each image still gets a pixel reading and can be marked. Generate a model reading from the Vision control once a key is available.

References stay in this browser. Notes export as one Markdown file, with the reading and your marks together.
