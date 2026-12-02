# GEMINI.md — Rules for the coding agent (keep this file in the repo root)

You are implementing **INCIte** exactly as specified in `SPEC.md`. Read `SPEC.md` fully before
every milestone. `SPEC.md` wins over your own preferences.

## Workflow
1. Work on **one milestone at a time** (SPEC §15). Never start the next milestone unless asked.
2. Before coding, write a short plan: files you will create/modify and tests you will write.
3. For logic modules (parsing, grading, scoring, verification, rules), **write tests first**, then implement until they pass.
4. After coding, run: `pnpm lint && pnpm typecheck && pnpm test`. All must pass. Fix failures — do not skip or delete tests.
5. Finish with a summary: what you built, what's tested, anything you had to decide (also logged in `DECISIONS.md`), and the exact commit message you suggest.
6. Commit style: `feat(inci): parse may-contain sections` / `test(score): …` / `chore: …` / `fix: …`. Small, frequent commits.

## Hard rules
- **Never invent citations, PMIDs, DOIs, or study results** — not in code, data files, tests, or UI copy. Test fixtures with PMIDs must come from real recorded API responses or be clearly fake (e.g. `"pmid": "TEST-1"`).
- **Never type PMIDs into `routine-rules.json` or any code.** Rule citations are found automatically at runtime by `research-rule.ts` and verified by exact-quote matching (SPEC §8.14).
- **Never let the LLM decide scores, verdicts, flags, or routine issues.** Those are deterministic code (SPEC §8).
- **Every LLM response is parsed with a Zod schema.** No `JSON.parse` result is used unvalidated.
- **No `any`.** Use `unknown` + Zod. TypeScript strict mode must stay on.
- **Do not add dependencies** that aren't in SPEC §1. If you truly need one, stop and ask.
- **Do not create files/folders not listed in SPEC §3** without logging why in `DECISIONS.md`.
- **Do not change `lib/schemas.ts` shapes** after Milestone 2 without asking.
- Use exact user-facing strings from `lib/data/copy.ts`. Don't write new UI copy inline if a constant exists.
- Never log or store the skin profile on the server (only its hash).
- Server-only modules (`lib/env.ts`, `lib/db/*`, `lib/llm/*`, `lib/sources/*`, `lib/pipeline/*`) start with `import "server-only";`.
- Secrets only from `lib/env.ts`. Never hard-code keys. Never commit `.env.local`.
- Unit tests never hit real network or DB.

## Code style
- Files kebab-case. Components: named exports, PascalCase. No default exports except Next.js pages/layouts.
- Functions small and pure where possible. Pipeline functions take `deps` as the last argument (`{ llm: LLMProvider }`) so tests can inject fakes.
- Prefer server components; add `"use client"` only for interactive components.
- Imports ordered: node/built-ins, external packages, `@/` internal, relative. Use the `@/*` path alias.
- Tailwind classes only; no CSS modules; no inline style objects except dynamic widths.
- Handle loading, empty, and error states for every async UI.

## When unsure
Pick the simplest option consistent with SPEC, write one line in `DECISIONS.md`
(`YYYY-MM-DD — <decision> — <why>`), and continue. Only stop and ask if the choice would change
a schema, add a dependency, or affect what the user sees in a major way.