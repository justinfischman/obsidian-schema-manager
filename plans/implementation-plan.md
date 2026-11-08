# Implementation Plan: Obsidian Schema Manager

Source of truth for scope: `project.devlang`. This file turns it into ordered work.

## Standing rules for this plan

- **Keep this plan updated.** When a phase starts, finishes, changes shape or a decision changes, update this file in the same change. Tick checkboxes, add notes under the phase, and record deviations in the Log at the bottom.
- **Keep ADRs and the CHANGELOG in step.** Every decision that matters gets an ADR in `docs/decisions/`, and every user-visible change gets a `CHANGELOG.md` entry. Neither is updated without the other. A change that adds an ADR also adds a changelog line, and the reverse.
- **Check in before each phase starts.** Do not begin a phase without the user's go-ahead.
- **Keep testing, docs and review proportionate (user, 2026-11-06).** Do not let non-crucial work slow delivery.
  - *Test thoroughly:* code that changes or can lose user data (migration, undo, frontmatter writes, hidden-file store, base overwrite protection, URI mutation gating) and pure logic with real edge cases (coercion, diff, name sanitizing, entity resolution). The 80% gate on `domain/` and `services/` stays, but do not chase coverage beyond it.
  - *Test lightly or not at all:* thin wrappers, simple getters, settings-section layout, modal markup, glue in `main.ts`. Cover the UI with the manual checklist, not automated tests.
  - *Review thoroughly:* the data-modifying paths above and the shared contracts. *Review lightly:* everything else, with a quick pass by the main thread instead of a separate reviewer.
  - *Docs:* one short ADR per real decision, a changelog line per user-visible change, and a concise README. No page that only restates the code.

## Status

| Phase | Name | Status |
|---|---|---|
| 0 | Scaffold and build pilot | Done |
| 1 | Domain | Done (d2dc3b8; spike follow-ups open) |
| 2 | Ports and test fakes | Done (uncommitted, for review) |
| 3 | Core services | Done (committed) |
| 4 | Migration, templates, bases and links | Done (committed) |
| 5 | Obsidian adapters | Done (committed 4f95cdf, manual vault checks pending) |
| 6 | UI and commands | Done (committed; includes inline `@@type:Name` suggest, quick create, per-type commands, template rendering on create, Open entity base; not yet tried in Obsidian; see docs/keyboard.md) |
| 7 | Settings tab | Done (committed; now built on `getSettingDefinitions` with a `display()` fallback). Not tried in Obsidian. Not built: editable `entityTypeKey`, "open folder", file export |
| 8 | Automation surface | Done, wired and committed. Not tried in Obsidian. |
| 9 | Testing and documentation | In progress (docs written, ADRs 0002 and 0003 still drafts pending Obsidian checks; coverage gate not measured) |
| 10 | Integration validation | Not started |

## Summary

Build the plugin in layers: scaffold and pilot, domain, ports and fakes, core services, migration, template/base/link services, Obsidian adapters, UI and commands, then automation, docs and validation.

## Risk assessment

**YELLOW.** There is no legacy code to break, but several external behaviors are unverified, and migrations modify user data.

| Risk | Why | Mitigation |
|---|---|---|
| `.base` file format | Not yet checked against current docs | Spike in Phase 1 before the generator is written |
| Templater API | Not verified | Spike behind the `TemplateEngine` port; built-in renderer as fallback |
| Obsidian Sync and dot-folders | Unverified | Schema export/import; document it |
| `processFrontMatter` rewrites YAML formatting and key order | Noisy diffs on migration | Pilot on one type in a test vault; show it in the preview |
| Vite library build with Obsidian externals | Obsidian needs CommonJS `main.js` | Pilot in Phase 0 |
| Large vaults during migration | Slow writes, event storms | Batching, self-event suppression, 5,000-note check |
| Migration data loss | Rename, retype and remove touch user data | Dry-run preview, backup setting (default on), undo log, destructive-op confirmation |

## Requirement coverage

| Requirement | Phase |
|---|---|
| R1 migration | 3, 4, 6 |
| R2 hidden folder | 2, 5 |
| R3 templates | 4, 5 |
| R4 and R5 picker, links | 4, 6 |
| R6 folders | 3 |
| R7 property types | 1 |
| R8 create unknown | 3, 6 |
| R9 bases | 4 |
| R10 automation | 8 |
| R11 build | 0 |
| R12 other plugins | 4, 5 |
| R13 docs | every phase, finalized in 9 |
| R14 tests | every phase |

## Starting state (observed 2026-11-06)

- `src/` holds only the sample `main.ts` (114 lines) and `settings.ts` (38 lines).
- `package.json` scripts: `dev: vite`, `build: tsc && vite build`, `lint: eslint .`. No `test` script; `vitest` is not installed. `vite` is `^8.3.6`.
- No `vite.config.ts`. `esbuild.config.mjs` exists but is unused.
- `manifest.json` is still `sample-plugin`, minAppVersion `1.0.0`. `versions.json` is `{"1.0.0": "1.0.0"}`.
- `.github/workflows/lint.yml` runs build and lint only, on Node 20, 22 and 24.
- Uncommitted before this work: `package.json`, `package-lock.json`, `tsconfig.json`. Leave them intact.
- No `docs/`, `CHANGELOG.md` or `plans/` existed before this plan.

## Parallel execution strategy

Added 2026-11-06. Nothing runs in parallel until the user approves each phase. I (the main thread) orchestrate; subagents do bounded work and report back in 20 lines or fewer.

### Rules that keep parallel work safe

1. **Freeze contracts before fan-out.** Parallel agents only start after the interfaces they share exist and compile (`PropertyType`, the ports, `SchemaDiff`, the settings shape). A contract change after fan-out stops the wave.
2. **Disjoint file ownership.** Each agent gets an explicit list of files it may create. It never edits another agent's files or the shared files below.
3. **Shared files have one owner: the main thread.** Agents return the lines to add instead of editing them.

   | Shared file | Why it collides |
   |---|---|
   | `src/main.ts` | Composition root wires everything |
   | `PropertyTypeRegistry.ts` registration list | Every property type adds a line |
   | `commands/CommandRegistry.ts` | Every command adds a line |
   | `package.json`, `package-lock.json`, `vite.config.ts`, `vitest.config.ts`, `tsconfig*.json` | One `npm install` at a time; lock file conflicts |
   | `plans/implementation-plan.md` | Status and log |
   | `CHANGELOG.md` and ADR numbers in `docs/decisions/` | Two agents would pick the same ADR number. I assign numbers before the wave starts |
   | `docs/` pages that several phases touch | Edited by one documentation agent per wave |

4. **No git operations by subagents.** Only the main thread commits, after the wave's checks pass. One commit per phase or logical unit, Conventional Commits.
5. **No installs inside a wave.** Dependencies are added in Phase 0 or between waves by the main thread.
6. **Each agent checks only its own scope**: its own test files via `vitest run <path>`. It does not run the full suite or `tsc` for the project, because other agents' unfinished files would make that fail for the wrong reason. The main thread runs the full `npm test`, `tsc`, and `npm run lint` after the wave and before the next one.
7. **Worktrees only when needed.** The default is the same tree with disjoint files, because a new worktree has no `node_modules` and needs its own install. Use `isolation: worktree` only if two agents could touch the same file, then merge in a fixed order and re-run checks after each merge.
8. **Independent review, where it matters.** A fresh `code-reviewer` (or `architecture-reviewer`) reviews waves that touch data-modifying paths or shared contracts: Phase 1 contracts, Phase 3 stores, Phase 4 migration, URI mutations. Other waves get a quick check by the main thread. The implementer never reviews its own work.
9. **Limit the wave size.** At most four agents per wave. More adds merge and review cost faster than it saves time.
10. **Obsidian itself is a single shared resource.** Manual vault testing (Phases 5 to 8) is serial and done by the user or the main thread. Agents never run against the user's real vault.
11. **Failure handling.** If one agent in a wave fails, the others finish; the main thread inspects the failure, fixes the contract or brief (not the symptom), then re-dispatches only that agent.

### Where parallelism helps (by phase)

| Phase | Serial part (main thread) | Parallel wave | Agents |
|---|---|---|---|
| 0 | Step 0 commit, then all scaffold edits in order | None. Config files are shared and the pilot must be reviewed as a whole | none |
| 1 | `PropertyType` contract, `PropertyDefinition`, `PropertyTypeRegistry`; then pilot one type (`text`) and review it | **Wave 1a:** the 9 remaining property types plus their tests, split across 3 agents by file. **Wave 1b:** `Schema`, `SchemaDiff`, `EntityType`, `EntityRef` plus tests (these need the registry but not each other, except `Schema` needs `SchemaDiff`'s shape, frozen first) | 3 to 4 `software-engineer`, paired with a `test-engineer` for tests |
| 1 spikes | None | **Can run alongside Phase 0 or 1, read-only:** Bases format spike and Templater API spike. Output is an ADR draft each; I assign the numbers 0002 and 0003 | 2 research agents (`general-purpose` with `web-fetch`/docs access) |
| 2 | Port interfaces (they are small and shape everything) | Fake `InMemoryVault` and the `obsidian` stub, which are independent files | 1 to 2 |
| 3 | `SchemaRegistry` and `EntityRepository` (they depend on each other's shape) | `EventBus`, `SchemaStore`, `EntityResolver`, `settings.ts` are independent | 3 |
| 4 | Migration chain: planner, then runner, then undo, with the rename pilot reviewed in between. Each step depends on the previous one | **Three streams at once:** migration (serial inside), `TemplateSync` (needs only `TemplateEngine` port), `BaseGenerator` (needs the Bases spike result), `LinkInserter` (independent) | 3 to 4 |
| 5 | None | Adapters need only the ports, so this can start right after Phase 2, alongside Phases 3 and 4. Adapter files are disjoint. Manual vault verification is serial | 2 |
| 6 | `EntityPickerModal` state design (it drives the commands) | Field renderers (one per type), `EntityEditModal`, `SchemaEditorModal` and `MigrationPreviewModal`, command files | 4 |
| 7 | `SettingsTab.ts` shell and `settings.ts` shape | One file per settings section | 3 to 4 |
| 8 | Action list shared by URI and commands | `UriHandler` and `PublicApi` | 2 |
| 9 | ADR numbering and CHANGELOG ownership | Test gaps (`test-engineer`), docs pages (`documentation-maintainer`), `AGENTS.md` fix | 3 |
| 10 | Full suite, build, lint, smoke test | Focused read-only reviews at the same time: `code-reviewer` on migration and undo, `security-auditor` on URI mutations and vault-only access. Add `performance-reviewer` only if the 5,000-note check is slow, and `architecture-reviewer` only if the layer check finds a violation | 2 read-only (up to 4 if needed) |

### Dependency graph (what can overlap)

- Phase 1 and the spikes overlap.
- Phase 2 ports can start once `PropertyDefinition`, `Schema` and `EntityRef` exist (they are the only domain types the ports mention).
- Phase 5 depends only on Phase 2, so it overlaps Phases 3 and 4.
- Phases 6 and 7 depend on Phase 3 and 4 service interfaces, not on Phase 5, but manual verification needs Phase 5.
- Phase 8 depends on Phases 3, 4 and 6.
- Phase 9 documentation runs beside each phase, not only at the end, so ADRs and the changelog never lag behind the code.

### Per-wave routine

1. Main thread freezes the contracts and assigns file lists and ADR numbers.
2. Dispatch the wave in a single message. Each brief has: the goal, exact owned paths, the contract files to read, acceptance criteria, how to run its own tests, and the 20-line report format. It does not repeat project background; it points at `project.devlang` and this plan.
3. Main thread merges registration lines, runs `tsc`, `npm test` and `npm run lint`, reviews the diff, and ticks this plan.
4. Fresh reviewer reads the result only for waves marked for independent review (rule 8); otherwise the main thread skims the diff.
5. Main thread updates the plan, the ADRs and the CHANGELOG together, then commits.
6. Check in with the user before the next phase.

### Estimated effect

Highest value: Phase 1 property types, Phase 4 streams, Phase 6 UI and Phase 10 reviews. Little or none: Phase 0, the migration chain, and manual Obsidian testing. Realistic saving is a third to a half of the wall-clock time for Phases 1 to 8, at the cost of more review and merge work. If a wave's files turn out to be coupled, fall back to serial rather than adding more coordination.

## Phase 0: Scaffold and build pilot

Prerequisite for everything. Stop here and review before Phase 1.

- [x] **Step 0 (decided 2026-11-06):** commit the pre-existing uncommitted changes (`package.json`, `package-lock.json`, `tsconfig.json`) on their own, before any scaffold edits, so the scaffold diff stays clean. Review the diff first and use a Conventional Commit message (for example `chore: update dependencies and tsconfig`). `project.devlang` and `plans/` are separate from that commit.
- [x] `manifest.json`: `id: schema-manager`, name `Schema Manager`, description, `minAppVersion: 1.9.0` (raised to 1.10.0 in Phase 1, see ADR 0002), `isDesktopOnly: false`. Update `versions.json` to `{"0.1.0": "1.9.0"}` (now `1.10.0`).
- [x] `package.json`: name, version `0.1.0`; `dev: vite build --watch`; add `test`, `test:coverage`, `typecheck`; add devDependencies `vitest` and `@vitest/coverage-v8`.
- [x] `vite.config.ts` (new): library mode, entry `src/main.ts`, format `cjs`, file name `main.js`, output at repo root, `emptyOutDir: false`. Externals: `obsidian`, `electron`, `@codemirror/*`, `@lezer/*`. Optional env variable to copy output into a vault plugin folder in dev.
- [x] `vitest.config.ts` (new): alias `obsidian` to `tests/stubs/obsidian.ts`; coverage on `src/domain/**` and `src/services/**`, 80% lines.
- [x] ~~`tsconfig.test.json`~~ Dropped: `tsconfig.json` now includes `tests/**` and `*.config.ts` so lint and typecheck share one project.
- [x] Delete `esbuild.config.mjs` and its ignore line in `eslint.config.mts`.
- [x] `.github/workflows/lint.yml`: add `npm test -- --coverage` after lint.
- [x] `docs/decisions/` exists with an index and ADR 0001 (Vite build); `CHANGELOG.md` created with an Unreleased entry for the scaffold.
- [x] **Pilot:** `npm run build` writes `main.js` at the repo root and loads in a test vault with the sample command working. Fix the config, not the symptom.
- Verify: `npm run build`, `npm run lint`, `npm test` (one placeholder test) all pass.
- Recovery: git revert; the earlier uncommitted changes stay intact.

## Phase 1: Domain (pure TypeScript, `src/domain/`)

Tests first for logic with real edge cases (coercion, diff, `folderFor`); keep trivial classes (`EntityRef`, simple getters) to a minimal test or none.

- [x] `PropertyDefinition.ts`: id, key, label, type id, required, default, options.
- [x] `properties/PropertyType.ts` (contract) and one file each: text, longText, number, checkbox, date, datetime, select, multiSelect, url, entityReference. Each has validate, coerce, defaultValue, toBaseColumn and a UI-free field descriptor.
- [x] `properties/PropertyTypeRegistry.ts`: register and look up; unknown id returns a clear error.
- [x] `Schema.ts`: ordered properties, unique ids and keys, `validate(frontmatter)`, `diff(newer)`.
- [x] `SchemaDiff.ts`: immutable operations (add, remove, rename, retype, reorder, defaultChange), `summarize()`, `isDestructive()`.
- [x] `EntityType.ts`: `folderFor(name)`, `owns(path, frontmatter)`.
- [x] `EntityRef.ts`: immutable value object.
- [x] **Spikes (no code in `src/`):** read the current Bases docs and a sample `.base` file; read the Templater API. Record results as ADRs (`0002-base-format.md`, `0003-templater-api.md`) and update `project.devlang` if either differs from what it says.
- Tests: coercion edge cases per type; rename detection by id; every diff operation; `folderFor` with sub-folder patterns and illegal characters.
- Verify: domain coverage at least 80%; no `obsidian` import in `src/domain/`.

## Phase 2: Ports and test fakes

- [x] `src/ports/`: `FileReader`, `FileWriter`, `FrontmatterEditor`, `HiddenFileStore`, `TemplateEngine`, `Notifier`, `Clock`.
- [x] `tests/fakes/InMemoryVault.ts`: backs all file ports, with failure injection for partial-migration tests. The ports share method names (`read`, `exists`), so one class cannot implement them all; the vault exposes facets `reader`, `writer`, `frontmatter`, `hiddenStore`. `FixedClock` and `RecordingNotifier` fakes added.
- [x] `tests/stubs/obsidian.ts`: minimal stubs so imports resolve (already present from Phase 0; extend as adapters need).
- Verify: fake round-trip test; the fake satisfies every port at compile time.

## Phase 3: Core services

- [x] `services/EventBus.ts`: typed events, unsubscribe.
- [x] `services/SchemaStore.ts`: load and save JSON via `HiddenFileStore`; validate on load; corrupt or newer-format files are reported and skipped, never overwritten.
- [x] `services/SchemaRegistry.ts`: in-memory types and schemas; emits "schema-changed".
- [x] `services/EntityRepository.ts`: list, find (name, alias, fuzzy), create in the type folder, unique names, sanitizing. Reads from the metadata cache, never scans the vault. Entities at any depth under the type folder; misplaced notes are reported, not moved.
- [x] `services/EntityResolver.ts`: parse `Type: Name`; open versus create.
- [x] `settings.ts`: typed settings, defaults, versioned load and migrate.
- Tests: corrupt and newer-format schema files; unique-name collisions; creation lands in the type folder; settings migration from an older version.

## Phase 4: Migration, templates, bases and links

Pilot first: implement one operation (rename a property) end to end through planner, runner and undo, review it, then implement the rest.

- [x] `services/migration/MigrationPlanner.ts`: dry run per type; counts and sample notes per operation.
- [x] `services/migration/MigrationRunner.ts`: batches, progress callback, one migration at a time, self-event suppression, frontmatter only, per-file failures collected.
- [x] `services/migration/UndoLog.ts`: writes `.schema-manager/migrations/TIMESTAMP.json`; restores from it.
- [x] Removed-property policy (ask / keep / delete) and optional backup.
- [x] `services/TemplateSync.ts`: rewrites the marker-delimited managed block, keeps the body, renders new notes via a `TemplateEngine`.
- [x] `services/BaseGenerator.ts`: builds `.base` content from a schema using the format from the Phase 1 spike; detects user edits by stored hash and writes a sibling file instead of overwriting.
- [x] `services/LinkInserter.ts`: wikilink, with alias, path style; separators for multiple links; clipboard fallback.
- [ ] Wire `TemplateSync` and `BaseGenerator` to "schema-changed" from the composition root, not from schema code. (Deferred to the composition root in `main.ts`, Phase 5/6.)
- Tests: every migration operation with undo; failure mid-batch; partial run resumed; template body preserved; base snapshot; edited base not overwritten.

## Phase 5: Obsidian adapters

- [x] `adapters/ObsidianVaultGateway.ts`: `vault.adapter` for hidden files, `fileManager.processFrontMatter`, `metadataCache` reads.
- [x] `adapters/TemplaterEngine.ts`: checks plugin availability before every call.
- [x] `adapters/BuiltinTemplateEngine.ts`: minimal renderer (name, date, property values).
- [x] `adapters/PluginDetector.ts`: detect Templater; notice and `obsidian://show-plugin?id=templater-obsidian` link when missing.
- Verify (manual): Templater present, then absent; hidden folder is created and read back after restarting Obsidian.

## Phase 6: UI and commands

- [x] `ui/fields/`: one renderer per property type; the reference renderer builds its dropdown from `EntityRepository`.
- [x] `ui/EntityPickerModal.ts`: type step, entity step, multi-select, "Create (name) as Type" row, recently used first.
- [x] `ui/EntityEditModal.ts`: form generated from the schema.
- [x] `ui/SchemaEditorModal.ts` and `ui/MigrationPreviewModal.ts`: add, remove, rename, retype, reorder; preview with destructive-op confirmation.
- [x] `commands/CommandRegistry.ts` plus one file per command: `openEntity`, `insertEntityLink`, `createEntity`, `editEntityType`, `manageEntityTypes`, `syncTemplates`, `regenerateBases`, `openBase`, `validateEntities`, `undoLastMigration`.
- [ ] Optional `Type: Name` input syntax and editor suggest (both off by default).
- [x] `main.ts`: composition root only; modals lazy-loaded.
- Tests: picker state (multi-select, create row, back navigation); field renderers; no pixel tests.

## Phase 7: Settings tab

- [x] `ui/settings/SettingsTab.ts` plus one file per section: Status, General, Entity types, Schema changes, Templates, Bases, Picker and links, Automation, Advanced. Folder suggest with validation; schema import and export.
- Verify: reload and confirm settings persist; an older `data.json` migrates.

## Phase 8: Automation surface

- [x] `api/UriHandler.ts`: `obsidian://schema-manager?action=...`; mutating actions gated by automation settings; errors become notices.
- [x] `api/PublicApi.ts`: `pickEntities`, `createEntity`, `openEntity`, `getSchema`.
- Tests: URI parsing; permission checks with mutation disabled; confirmation path.

## Phase 9: Testing and documentation

Keep this phase lean (see the proportionality rule at the top). Fill gaps in the high-risk areas, reach the 80% gate, and write only the docs that carry information. Skip anything that only restates the code.

Tests:
- [ ] `tests/domain/**`: property types, schema, diff.
- [ ] `tests/services/**`: repository, resolver, migration, template sync, base generation, link insertion.
- [ ] `tests/api/UriHandler.test.ts`: parsing and permissions.
- [ ] `tests/settings.test.ts`: version migration.
- [ ] Coverage gate: 80% lines on `domain/` and `services/`.

Documentation:
- [x] `README.md`: install, quick start.
- [x] `CHANGELOG.md`: Keep a Changelog format, in step with `docs/decisions/`.
- [x] `docs/architecture.md`: layers and flows.
- [ ] `docs/decisions/NNNN-*.md`: one ADR per decision in the devlang, each matched by a changelog entry.
- [x] `docs/settings.md`, `docs/automation.md`.
- [x] `docs/manual-test-checklist.md`: Templater present and absent, mobile, large vault.
- [x] Update `AGENTS.md`: it names Vite already.

## Phase 10: Integration validation

- [ ] Full test suite with coverage.
- [ ] `npm run lint` and `npm run build` pass; no import errors.
- [ ] Smoke test in a clean vault: create a type, add a reference property, create an entity through the picker, rename a property and confirm all notes update, check template and base regenerated, insert several backlinks, trigger a URI action.
- [ ] Mobile smoke test and a 5,000-note performance check.
- [ ] Confirm no `obsidian` import outside `adapters/` and `ui/` (lint rule or grep check).

## Open questions

1. Spikes done (draft ADRs 0002, 0003). Still unverified in a real vault, to settle before Phase 4 `BaseGenerator`: `.base` view `sort:` key, whether Obsidian keeps comments/unknown keys on re-save, Templater behaviour while loading, `<% %>` quoting in YAML. Then promote the ADRs from draft.
1a. Default registry registering all 10 property types is not built yet (composition root, Phase 3 or `main.ts`).
2. Obsidian Sync handling of dot-folders is unverified; export and import is the fallback.
3. Backup location for migrations is undecided (suggested `.schema-manager/backups/`).
4. The Vite output must be CommonJS at the repo root; Phase 0 proves it.
5. `AGENTS.md` says esbuild is required and is stale against the Vite decision.
6. ~~Display name~~ Resolved 2026-11-06: the display name is "Schema Manager" (id `schema-manager`).

## Log

- 2026-11-06: Plan created from `project.devlang`. No phases started.
- 2026-11-06: User asked to keep testing, documentation and review proportionate. Added the rule at the top and trimmed review and test scope in the parallel strategy and Phases 1, 9 and 10. The 80% coverage gate is unchanged.
- 2026-11-06: Added the parallel execution strategy. No agents started.
- 2026-11-06: Decisions recorded, nothing executed. Display name is "Schema Manager". The existing uncommitted changes are committed first, as Phase 0 step 0.
- 2026-11-06: Phase 0 done. Step 0 committed as f654e3f. Scaffold (manifest, Vite, Vitest, CI test step, ADR 0001, CHANGELOG) is uncommitted for review. Build, lint, typecheck and the placeholder test pass. Deviations: no `tsconfig.test.json`; sample `src/settings.ts` deleted and `src/main.ts` replaced by a minimal plugin with a `Show version` command (the sample code failed the obsidianmd lint rules); lint ignores `vite.config.ts`, `vitest.config.ts` and `coverage`. Not done: loading `main.js` in a real vault (no Obsidian access from here).
- 2026-11-06: Pilot confirmed by the user: built `main.js` loads in a vault and the Show version command works. Phase 0 closed; scaffold committed. Waiting for the go-ahead on Phase 1.
- 2026-11-06: Phase 1 done, committed as d2dc3b8; plans/ and project.devlang committed afterwards. Pilot (`text`) reviewed, then 3 agents wrote the other 9 types and 1 wrote `Schema`, `EntityType`, `EntityRef`; main thread wrote the contracts and `SchemaDiff`. 68 tests pass, domain coverage 97% lines, typecheck and lint clean, no `obsidian` import in `src/domain/`. Spikes produced draft ADRs 0002 (Bases) and 0003 (Templater). Consequences: `minAppVersion` raised to 1.10.0 (Bases). Still unverified in a real vault: whether Obsidian keeps comments/unknown keys when it re-saves a `.base`, the view `sort:` key, and Templater behaviour while loading. Deferred: a default registry that registers all 10 types (composition root, Phase 3/`main.ts`); `project.devlang` not yet updated for the 1.10.0 minimum.
- 2026-11-06: Plan reviewed and brought up to date before handing off to another agent. Phases 0 and 1 done and committed (f654e3f, 4227dd6, d2dc3b8, 3ced401); working tree clean. Next: Phase 2, not started, waiting for the user's go-ahead. Open items are in Open questions 1, 1a, 2, 3 and 5; `project.devlang` minimum version corrected to 1.10.0.
- 2026-11-06: Phase 2 done, uncommitted. Seven ports in `src/ports/`; `InMemoryVault` with `failOn(operation, {skip, times})` injection; fake round-trip test. 74 tests pass, typecheck and lint clean. Deviation: facets instead of one class implementing all ports (method-name clash). `FrontmatterEditor` is read/update only. Phase 3 not started.
- 2026-11-06: Phase 2 committed as f8b5ff1. Phase 3 done: `EventBus`, `SchemaRegistry` (main thread), `SchemaStore` + `safePaths`, `EntityRepository`, `EntityResolver`, `settings.ts` (3 agents). Independent review found path traversal via `folder`, frontmatter injection via property keys, and missing schema checks; all fixed with tests. 150 tests pass, tsc and lint clean, coverage 97% lines. Known limits: `HiddenFileStore` has no rename so `SchemaStore.save` is not atomic; `EntityRepository.misplaced` only sees the type's fixed folder (finding notes elsewhere needs a metadata-cache port, decide in Phase 5); `Schema` constructor accepts any version number, only `SchemaStore.save` checks it. Phase 4 not started.
- 2026-11-06: Phase 4 done, uncommitted. Rename pilot (planner, runner, undo) reviewed by the main thread, which found an undo-durability gap (edit could succeed without a saved undo entry); fixed by saving before-states with `pendingPaths` first. Then 4 agents: remaining operations plus backup, `TemplateSync`, `BaseGenerator`, `LinkInserter`. Independent review found same-key operation planning, non-retryable undo, key order, `__proto__` keys, unvalidated undo paths, sibling `.generated.base` overwrite and duplicate template keys; all fixed with tests. 257 tests pass, tsc and lint clean, 97.7% line coverage. New: ADR 0004, `ChangeSuppressor` port, changelog line. Known limits: backups are not pruned or restored by code; `UndoLog.undo` is public so callers must use `MigrationRunner.undoRecord`; the `.base` column ids, `sort:` key and comment preservation are still unverified in a real vault (Open question 1); events wiring is deferred to the composition root. Phase 5 not started.
- 2026-11-06: Phase 4 committed as b355470. Phase 5 done, uncommitted: `ObsidianVaultGateway` (4 facets, injected `parseYaml`), `TemplaterEngine`, `BuiltinTemplateEngine`, `PluginDetector`, plus `ObsidianNotifier`, `SystemClock`, `FlagChangeSuppressor` (needed by the composition root, not in the original list). 2 agents; independent review found frontmatter data loss on update (object items in arrays), stale metadataCache reads, rename of non-notes, token pre-pass order, and a notice that could throw; all fixed with tests. 314 tests pass, tsc and lint clean. Known limits: Templater `RunMode` value, member names and `tp.file.title` (names the template) are unverified; `ObsidianNotifier`/`SystemClock` are untested; rename may leave empty parent folders on failure. Manual checks (Templater present then absent; hidden folder survives restart) are still to do. Phase 6 not started.
- 2026-11-06: Phase 5 committed as 4f95cdf. Phase 6 done, uncommitted: UI state classes, field renderers, 6 modals (lazy-loaded, inlined into one `main.js`), 10 commands plus `CommandRegistry`, `compose.ts` composition root, `SchemaChangeAutomation` (schema-changed -> TemplateSync/BaseGenerator, two new settings), default property type registry, name prompt for new types. 5 agents; independent review found a HIGH (migration ran before the schema save could fail), no edit lock, half-created note on failed create, overlapping type folders, an unhandled load rejection; all fixed with tests. 408 tests, tsc, lint and build clean. Not done: optional `Type: Name` input syntax and editor suggest. Known limits: `createEntity` ignores `templatePath` (the repository builds the note); `editEntityType` re-plans after an `ask` answer so the approved counts come from the `keep` plan; undo restores notes but not the saved schema (open question for the user); the `entityTypeKey` setting is read once and new notes hardcode `entityType` (matters from Phase 7); views were never opened in Obsidian.
- 2026-11-06: Undo now restores the saved schema as well as the notes (user decision: schema and notes must always match). Each migration record stores `schemaBefore`, a snapshot of the schema file; `undoLastMigration` restores it through `SchemaStore.restore` and updates the registry (which emits `schema-changed`) only after every note restored. Records from before this change have no snapshot and restore notes only. Known limit: a schema edit that migrated no notes and came after the undone migration is lost with the restore.
- 2026-11-06: Phase 7 started on the user's go-ahead. `SettingsStore` (validates, saves, then exposes), `SettingsTab` plus 5 sections, wired in `main.ts`. 416 tests, tsc and build clean; lint has one warning (declarative `getSettingDefinitions` needs Obsidian 1.13, `minAppVersion` is 1.10.0). `entityTypeKey` is deliberately not editable: the repository and schema editor hardcode `entityType`, so changing it would orphan notes. Not tried in Obsidian.
- 2026-11-06: Phase 7 finished except Automation (committed 3b97f02). Added Entity types, Schema import/export, General and Advanced sections; `SchemaPorter` (versioned envelope, validate-all-then-write, rollback on failed save, no note migration); folder field with suggestions in the schema editor; `TypeIdentityCheck` moved to `src/services`. Export is clipboard only; "open folder" not built (no public API); `entityTypeKey` stays fixed. 460 tests, 98% line coverage, tsc, build clean, lint 1 accepted warning. Not tried in Obsidian (FolderSuggest, TextAreaModal, list redraws, clipboard untested).
- 2026-11-06: Phase 8 core committed as 3a8da8e (new files only, 11 tests). Only `create` mutates; refused when `allowMutations` is false, confirmed when `confirmMutations` is true; permissions are re-read on every request. Wiring still to do: `registerObsidianProtocolHandler('schema-manager', ...)` in `main.ts`; build `PublicApi` and `UriHandler` in `compose.ts` (picker adapter over `dialogs.picker`, `showSchema` opens the schema editor); expose the API as `plugin.api`; add settings `allowUriMutations` (false) and `confirmUriMutations` (true) with a settings version bump and migration test; Automation section in the tab.
- 2026-11-06: ADR 0005 (schema edit flow) written, `AGENTS.md` esbuild line corrected to Vite, ADR index fixed (0004 and 0005); uncommitted. ADR claims about `validateForSave` and the `NON_MIGRATING` skip were not checked against the code.
- 2026-11-06: Phase 8 wired, uncommitted: `src/composeApi.ts` builds `PublicApi` and `UriHandler` (permissions re-read from settings on each request), `main.ts` registers the `schema-manager` protocol handler and sets `plugin.api`, settings v2 adds `allowUriMutations` (default off) and `confirmUriMutations` (default on), `AutomationSection` added. 469 tests, tsc and build clean, lint one accepted warning. Not tried in Obsidian. Phase 9 started: wrote `docs/settings.md`, `docs/automation.md`, `docs/manual-test-checklist.md`, README and a CHANGELOG entry. ADR 0005 checked against `EntityTypeEditing.ts` and `SchemaStore.ts`: `validateForSave` and the `NON_MIGRATING` (reorder, defaultChange) skip are accurate; corrected step 1, because an empty diff with changed name or folder still saves.
- 2026-11-06: Keyboard-first work (uncommitted, not tried in Obsidian): inline popup (`src/editor/`), `quick-create-entity`, opt-in `Create <Type>` commands (`TypeCommandSync`), shared `EntityCreator`, `ModalKeyboard` hints and Ctrl/Cmd+Enter, settings v3 (`inlineTrigger`, `typeCommandIds`). Docs: `docs/keyboard.md`, settings, manual checklist, CHANGELOG, ADR 0006. Known limits: inline Enter picks the first item, Create label uses straight quotes, no link if the text changed during create, default create ignores `templatePath` (`EntityRepository.ts:82-98`).
- 2026-11-07: Settings tab adopts getSettingDefinitions (705179e); architecture doc and ADR 0002/0003 alignment (74d1b79); base folder filter and empty-property backfill fixes (7de8ebf, eb278fb). Release 0.1.0 kept, isDesktopOnly false until mobile is tried. Remaining: Obsidian checks in docs/manual-test-checklist.md, coverage gate.
