# 0003: Integrate with Templater through its plugin instance, with a fallback

Status: draft (2026-11-06)

## Context
Schema-manager wants to create notes and sync frontmatter from templates. Templater (`id: templater-obsidian`, v2.26.0 on master) is the common template plugin. It publishes no documented API for other plugins; its docs cover template syntax only. The surface below was read from source (`SilentVoid13/Templater` master: `src/main.ts`, `src/core/Templater.ts`, `src/settings/Settings.ts`), not from a stable contract, so it can change without notice.

## Decision
1. Detect: `app.plugins.enabledPlugins.has("templater-obsidian")` then `app.plugins.plugins["templater-obsidian"]`. Both are undocumented internals of Obsidian (absent from the typed `obsidian` API); cast to a local interface and guard every access.
2. Use only this verified surface (class `Templater`, reached as `plugin.templater`, set in `onload` at `main.ts:27`):
   - `create_new_note_from_template(template: TFile | string, folder?: TFolder | string, filename?: string, open_new_note = true): Promise<TFile | undefined>`
   - `parse_template(config: RunningConfig, template_content: string): Promise<string>`; `config` comes from `create_running_config(template_file: TFile | undefined, target_file: TFile, run_mode: RunMode)`. `RunMode` and `RunningConfig` are not exported to us, so mirror them locally (unverified whether the enum values are stable).
   - `overwrite_file_commands(file: TFile, active_file = false): Promise<void>` runs the commands already in `file` and writes the result back with `vault.modify`.
   - `write_template_to_file(template_file: TFile, file: TFile): Promise<void>` and `append_template_to_active_file(template_file: TFile)`.
   - `plugin.settings.templates_folder: string` for locating templates.
3. Prefer `create_new_note_from_template` for creation; do not call `parse_template` directly unless we need the rendered string, because it needs a hand-built `RunningConfig`.
4. Templates carrying schema frontmatter: keep the YAML as the first block. Quote any `<% %>` expression in a YAML value (for example `title: "<% tp.file.title %>"`), since unquoted tags are not valid YAML before rendering. Schema-manager owns the static keys; Templater owns the dynamic values. Sync means rewriting the static keys in the template file with `processFrontMatter`-style edits that leave `<% %>` text untouched. Test this on real templates.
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

## Implementation notes (Phase 5)
- `TemplaterEngine` runs our `{{token}}` pass first, then Templater's `parse_template`, so output matches the fallback when Templater is absent. The target file is the template itself, so `tp.file.title` names the template; creation should move to `create_new_note_from_template` if that matters.
- `RunMode` is injectable and defaults to 0 (unverified).
- One notice per engine: install link when Templater is not listed as enabled, "still loading" when listed without an instance.
