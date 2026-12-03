# Decisions

- 2026-12-03 — Installed `server-only` package and aliased it in `vitest.config.ts` via an inline plugin — `SPEC.md` §2 and `GEMINI.md` require `import "server-only";` in server-only modules, and the inline Vitest plugin avoids creating an extra stub file outside `SPEC.md` §3.

- 2026-12-03 — Selected shadcn/ui Radix preset (`radix-nova`) and generated `components.json` + `lib/utils.ts` via `shadcn` CLI — standard Radix primitives match `SPEC.md` §11.1.
- 2026-12-03 — Configured `allowBuilds` (`esbuild: true`, `protobufjs: false`, `sharp: false`, `unrs-resolver: false`) in `pnpm-workspace.yaml` — required by pnpm v12 so `esbuild` builds for Vitest/tsx while ignoring unused build scripts.
- 2026-12-03 — Typed `RootLayout` props with `Readonly<{ children: React.ReactNode }>` instead of `LayoutProps<"/">` in `app/layout.tsx` — allows `pnpm typecheck` (`tsc --noEmit`) to pass in CI before `next build`.
