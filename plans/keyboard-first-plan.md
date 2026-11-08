# Keyboard-first entity creation: remaining steps

Written 2026-11-06 as a handoff. Shared spec (syntax, objects, behaviour): `/private/tmp/claude-501/-Users-justinfischman/Documents-projects-obsidian-schema-manager/866e632b-96fe-484b-93ee-41853981787f/scratchpad/keyboard-spec.md`. If that file is gone, rebuild it from "Decisions" below.

Read first: `AGENTS.md`, standing rules in `plans/implementation-plan.md`. Do not commit until the user asks. Use Conventional Commits with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; split by concern.

## Decisions (user-approved)
- Inline syntax `<trigger><type>:<name>`, e.g. `@@book:Dune`. Trigger is the setting `inlineTrigger`, default `@@` (not `$$`, which is LaTeX math). 2-4 chars, no whitespace, no `[`, `]`, `:`.
- Inline popup suggests types, then existing entities (link) and a final "Create '<name>'" item. Enter selects, Esc dismisses and leaves text, typing keeps filtering, footer hint "↵ select · esc dismiss".
- `quick-create-entity` command: one input, `book:Dune`, Enter creates and opens, Esc cancels.
- Existing `create-entity` stays (user binds the hotkey). Per-type "Create <Type>" commands only for types in `typeCommandIds` (opt-in toggle in Entity types settings).
- Every modal works keyboard-only (Tab, Enter, Esc) and it is obvious the user can keep typing.

## State at handoff
- Done and unchecked by the orchestrator: three small fixes (picker `query` prefill, `templatePath` as an explicit template for `create`, `ask`-policy preview now uses delete-plan counts). Agent reported 492/494 tests; the 2 failures were stage A's in-progress settings edits. Files: `src/ui/contracts.ts`, `src/ui/state/PickerState.ts`, `src/composeApi.ts`, `src/api/UriHandler.ts`, `src/api/PublicApi.ts`, `src/services/TemplateSync.ts`, `src/services/EntityRepository.ts`, `src/commands/EntityTypeEditing.ts`, `src/ui/MigrationPreviewModal.ts`, `docs/automation.md`, `CHANGELOG.md`.
- Stage A (agent `a062493f215fa0217`) was still running: settings v3 (`inlineTrigger`, `typeCommandIds`), `InlineEntityParser`, `EntitySuggestions`, `quick-create-entity` modal, per-type command registrar, settings UI. Its result is unknown. Check `git status` and `git diff --stat` first.

## Steps
1. Verify state (5 min): `git status --short`, `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build`. If stage A is incomplete, finish it per the spec; fix `tsc` errors at `src/commands/CommandRegistry.ts:27` and `tests/commands/entityCommands.test.ts:38,48` (an `EntityCreator` signature change).
2. Stage B, inline suggest (about 45 min, one agent): `InlineEntitySuggest` extending `EditorSuggest`, consuming the stage A parser and suggestions. Register in `main.ts` via `registerEditorSuggest` (lifecycle only). Reads trigger from current settings on each keystroke. Selecting inserts a link in `linkStyle`; Create uses the existing create path. Tests for suggest logic; the Obsidian shell stays thin.
3. Stage D, keyboard audit (about 30 min, one agent, parallel with step 2): check every modal (picker, schema editor, migration preview, TextAreaModal, quick create) for Tab/Enter/Esc, focus on open, and an instructions footer. Fix gaps; note anything that cannot be verified without Obsidian.
4. Docs (15 min): `docs/settings.md` (new fields), `docs/automation.md` or a new `docs/keyboard.md` (syntax, commands, per-type opt-in, hotkey tips), `docs/manual-test-checklist.md` (inline popup, Esc, quick create, per-type command toggle, hotkey binding), `CHANGELOG.md`, status and log in `plans/implementation-plan.md`.
5. Review (15 min): run `code-reviewer` on the full diff, bounded to data-modifying paths (note creation, link insertion, command registration cleanup on unload).
6. Final checks and `POST-CHANGE AUDIT` block. Then ask the user to commit, split: `feat(settings)`, `feat(commands)`, `feat(editor)`, `fix(api)` for the three small fixes, `docs`.
7. User manual test in a throwaway vault (needs the user): build, copy `main.js`, `manifest.json`, `styles.css` to `<Vault>/.obsidian/plugins/schema-manager/`, then follow `docs/manual-test-checklist.md`. Start with: type `@@book:Dune` in a note.

## Still open (not in this plan)
- Nothing has been tried in Obsidian (settings tab, protocol handler, `plugin.api`, FolderSuggest, TextAreaModal, clipboard export, Phase 5 checks: Templater RunMode, `.base` column ids and sort key, comment preservation).
- `docs/architecture.md` missing; ADRs 0002 and 0003 still drafts; `entityTypeKey` stays non-editable on purpose.
- Release prep after manual tests: bump `manifest.json` and `versions.json`, tag without a leading `v`.
