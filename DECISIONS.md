# Decisions

- 2026-12-03 — Installed `server-only` package and aliased it in `vitest.config.ts` via an inline plugin — `SPEC.md` §2 and `GEMINI.md` require `import "server-only";` in server-only modules, and the inline Vitest plugin avoids creating an extra stub file outside `SPEC.md` §3.

- 2026-12-03 — Selected shadcn/ui Radix preset (`radix-nova`) and generated `components.json` + `lib/utils.ts` via `shadcn` CLI — standard Radix primitives match `SPEC.md` §11.1.
- 2026-12-03 — Configured `allowBuilds` (`esbuild: true`, `protobufjs: false`, `sharp: false`, `unrs-resolver: false`) in `pnpm-workspace.yaml` — required by pnpm v12 so `esbuild` builds for Vitest/tsx while ignoring unused build scripts.
- 2026-12-03 — Typed `RootLayout` props with `Readonly<{ children: React.ReactNode }>` instead of `LayoutProps<"/">` in `app/layout.tsx` — allows `pnpm typecheck` (`tsc --noEmit`) to pass in CI before `next build`.
- 2026-12-03 — Strip Unicode superscript footnote digits (`¹²³⁴⁵⁶⁷⁸⁹⁰`) before `.normalize("NFKC")` in `lib/inci/parse-inci.ts` — `NFKC` turns `¹²³` into ASCII digits, which must stay distinguishable from legitimate numbered INCI names like `Quaternium-15`.
- 2026-12-03 — Omitted `import "server-only";` from `lib/db/schema.ts` while keeping it on `lib/db/client.ts` and `lib/db/queries.ts` — `drizzle-kit` loads `schema.ts` in plain Node without `react-server` conditions.
- 2026-12-03 — Added `scripts/lib/csv.ts` for RFC-4180 CSV parsing and CosIng header scanning — avoids adding an external CSV dependency outside `SPEC.md` §1.
- 2026-12-03 — Added `--conditions=react-server --env-file-if-exists=.env.local` to `tsx` scripts in `package.json` — lets CLI scripts load `.env.local` and import `server-only` modules in Node 22+.
- 2026-12-03 — Added `stopNodes: ["*.ArticleTitle", "*.AbstractText"]` + `cleanXmlText` in `lib/sources/pubmed.ts` — prevents `fast-xml-parser` from scrambling inline `<i>`/`<sup>` words in PubMed titles and abstracts while preserving `p < 0.05` entities.
- 2026-12-03 — Added `scripts/record-pubmed-fixtures.ts` (explicitly requested in Milestone 5) — one-off fixture recorder for real PubMed API responses.
- 2026-12-03 — Verified `responseJsonSchema` (with raw `z.toJSONSchema`) works directly against Gemini (`gemini-3.5-flash-lite`), with `responseSchema` + `lib/llm/sanitize-schema.ts` kept as automatic fallback on 400 schema rejection (`SPEC.md` §7.4).
- 2026-12-03 — Added `lib/errors.ts` (`AppError`), `lib/logger.ts`, and `lib/llm/sanitize-schema.ts` in Milestone 6 — `AppError` and structured logging are required by `GeminiProvider` retries/timeouts and `SPEC.md` §3/§10.
- 2026-12-03 — Added optional `promptName?: string` on `LLMProvider` call args (`lib/llm/provider.ts`) — lets `FakeProvider` key canned responses by prompt `name` and `GeminiProvider` log prompt names without logging full prompts.
- 2026-12-03 — Normalized `total` via `Number(capped.toPrecision(12))` before rounding to 1 decimal in `lib/pipeline/score-product.ts` — avoids IEEE-754 drift (e.g., `1.5 * 0.7 = 1.0499999999999998`) rounding `1.05` down to `1.0`.
- 2026-12-03 — Included `abstract` on `ResearchedClaim` in `lib/pipeline/research-ingredient.ts` (stripped before `ProductReport.citations`) — needed by `verifyNarrative` (§8.11 step 3) to verify `title + abstract` contains mentioned ingredients.
- 2026-12-03 — Added `scripts/smoke-analyze.ts` (explicitly requested in Milestone 8) — end-to-end CLI smoke test for `analyzeProduct`.
- 2026-12-03 — Removed `cacheComponents: true` and `partialPrefetching: true` (added by `create-next-app` 16.4.6) from `next.config.ts` — `cacheComponents` is incompatible with `export const runtime = "nodejs"` required by `SPEC.md` §10 on API routes.
- 2026-12-04 — Added `scripts/smoke-resolve.ts` (explicitly requested in Milestone 9) — verifies live product resolution across DB, Open Beauty Facts, grounded web search, and barcode.
- 2026-12-07 — Set `"build": "next build --webpack"` in `package.json` and added `pnpm build` to `.github/workflows/ci.yml` — Turbopack `next build` panics in this environment (`PostCssTransformedAsset` worker exit), whereas webpack builds cleanly for production and Vercel deployments.
