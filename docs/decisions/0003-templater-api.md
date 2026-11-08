# 0003: Integrate with Templater through its plugin instance, with a fallback

Status: draft (2026-11-06)

## Context
Schema-manager wants to create notes and sync frontmatter from templates. Templater (`id: templater-obsidian`, v2.26.0 on master) is the common template plugin. It publishes no documented API for other plugins; its docs cover template syntax only. The surface below was read from source (`SilentVoid13/Templater` master: `src/main.ts`, `src/core/Templater.ts`, `src/settings/Settings.ts`), not from a stable contract, so it can change without notice.

## Decision
1. Detect: `app.plugins.enabledPlugins.has("templater-obsidian")` then `app.plugins.plugins["templater-obsidian"]`. Both are undocumented internals of Obsidian (absent from the typed `obsidian` API); cast to a local interface and guard every access.
2. (Superseded in part; see "Implementation as built".) Use only this verified surface (class `Templater`, reached as `plugin.templater`, set in `onload` at `main.ts:27`):
   - `create_new_note_from_template(template: TFile | string, folder?: TFolder | string, filename?: string, open_new_note = true): Promise<TFile | undefined>`
   - `parse_template(config: RunningConfig, template_content: string): Promise<string>`; `config` comes from `create_running_config(template_file: TFile | undefined, target_file: TFile, run_mode: RunMode)`. `RunMode` and `RunningConfig` are not exported to us, so mirror them locally (unverified whether the enum values are stable).
   - `overwrite_file_commands(file: TFile, active_file = false): Promise<void>` runs the commands already in `file` and writes the result back with `vault.modify`.
   - `write_template_to_file(template_file: TFile, file: TFile): Promise<void>` and `append_template_to_active_file(template_file: TFile)`.
   - `plugin.settings.templates_folder: string` for locating templates.
3. (Superseded in part; see "Implementation as built".) Prefer `create_new_note_from_template` for creation; do not call `parse_template` directly unless we need the rendered string, because it needs a hand-built `RunningConfig`.
4. (Superseded in part; see "Implementation as built".) Templates carrying schema frontmatter: keep the YAML as the first block. Quote any `<% %>` expression in a YAML value (for example `title: "<% tp.file.title %>"`), since unquoted tags are not valid YAML before rendering. Schema-manager owns the static keys; Templater owns the dynamic values. Sync means rewriting the static keys in the template file with `processFrontMatter`-style edits that leave `<% %>` text untouched. Test this on real templates.
5. Fallback when Templater is absent, disabled, or the call throws or the method is missing: create the note with `vault.create` from the template body (strip nothing, render only our own `{{title}}`-style tokens), insert frontmatter via `app.fileManager.processFrontMatter`, and show a one-time Notice that dynamic `<% %>` tags were left unrendered. Never fail the command.
6. Feature-detect each method (`typeof fn === "function"`) at call time; do not depend on version numbers.

## Consequences
- We depend on undocumented internals; a Templater refactor can break integration. The fallback and per-method guards contain the damage, and a Vitest stub for `plugin.templater` should cover both paths.
- `minAppVersion` is unaffected; Templater stays an optional runtime dependency, not bundled and not in `package.json`.
- Templater's own file-creation triggers (`trigger_on_file_creation_mode`, `folder_templates`) may also render a note we create; avoiding double rendering is unverified.

## Unverified
- Exact `RunMode` enum values and `RunningConfig` shape across versions.
- Whether `create_new_note_from_template` resolves `undefined` on user-visible errors only, or also throws.
- Behaviour with `enabledPlugins` when Templater is installed but loading asynchronously at startup (wait for `app.workspace.onLayoutReady`).
- Context7 was not available in this session; all findings come from curl of raw GitHub source and docs.

## Implementation as built (supersedes points 2, 3, 4 and 5 where they differ)
- Only two Templater members are used: `create_running_config` and `parse_template`, each feature-detected as a function (`src/adapters/TemplaterEngine.ts:74-85`). `create_new_note_from_template` and the other methods in point 2 are not called, so point 3 was not followed: the plugin renders text and creates the note itself through `EntityRepository.create` (`src/commands/EntityCreator.ts`).
- `TemplaterEngine` runs the built-in `{{token}}` pass first, then `parse_template`, so output matches the fallback when Templater is absent. The running config is built with the template file as both template and target, so `tp.file.title` names the template, not the new note (`TemplaterEngine.ts:33-34`).
- `RunMode` is injectable and defaults to 0 (`TEMPLATER_RUN_MODE_CREATE_NEW`, `TemplaterEngine.ts:10`), unverified.
- Detection (`src/adapters/PluginDetector.ts`) uses `app.plugins.enabledPlugins` and `app.plugins.plugins`, re-checked on every render, every access guarded. The setting `templateEngine` (`auto`/`templater`/`builtin`) is applied per render by `ConfiguredTemplateEngine` (`src/compose.ts`).
- Fallback (point 5): when Templater is absent, still loading, lacks a member, the template file is missing, or `parse_template` throws, the built-in result is returned and one notice is shown per engine instance: install link when not listed as enabled, "still loading" when listed without an instance, plain "left unrendered" otherwise. A failing notifier never fails the command. Frontmatter is not inserted through `processFrontMatter`; the entity type key is added after creation only if the template lacks it (`EntityCreator.ts`).
- Template sync (point 4) is a text edit, not a frontmatter API call: `TemplateSync` replaces only the block between `# schema-manager:start` and `# schema-manager:end` with `key: <JSON default>` lines, inserts the block if missing, and refuses (`damaged`/`refused`) on unclosed frontmatter, marker problems or a schema key declared outside the block (`src/services/TemplateSync.ts`). Static keys only; `<% %>` text elsewhere in the file is not touched.

## Verification status
Verified by code and tests (stubbed Templater, not the real plugin): present, absent, loading, broken and throwing paths, token pre-pass before Templater, once-per-session notice, late enablement (`tests/adapters/TemplaterEngine.test.ts:49-137`); block rewrite, idempotence, CRLF and BOM, damaged-marker refusal (`tests/services/TemplateSync.test.ts:80-234`).

Still unverified in Obsidian. Do not mark this ADR accepted until the user has checked:
- [ ] With Templater enabled, create an entity whose template has `<% tp.date.now("YYYY-MM-DD") %>` and a `<% %>` value in quoted YAML: the tags render. If they do not, try other `RunMode` values (the constructor takes one) and record which works in the installed Templater version.
- [ ] `tp.file.title` in a template renders the template's name (known limitation); note whether that is acceptable.
- [ ] Templater's own triggers (`trigger_on_file_creation_mode`, `folder_templates`) do not render the new note a second time.
- [ ] Right after startup, with Templater enabled, creating an entity either renders or shows the "still loading" notice, never an error.
- [ ] Templater disabled: the built-in engine is used and one notice appears.
- [ ] Template sync on a real template with `<% %>` tags and comments keeps all non-block text byte for byte.
- [ ] Version check: record the Templater version tested. The members used are internal and may change.
