# 0001: Build with Vite in library mode

Status: accepted (2026-11-06)

## Decision
Bundle `src/main.ts` to a CommonJS `main.js` at the repo root with Vite library mode. Externals: `obsidian`, `electron`, `@codemirror/*`, `@lezer/*` and Node built-ins. Test with Vitest, aliasing `obsidian` to `tests/stubs/obsidian.ts`.

## Why
The repo already moved to Vite (commit f654e3f), and one toolchain for build and test keeps config small. `AGENTS.md` still names esbuild and is stale.

## Consequences
`esbuild.config.mjs` is removed. `main.js` stays untracked.
