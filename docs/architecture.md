# Architecture

How the plugin is put together and where to change it. Every claim below was read from the source named beside it. Behaviour in a running Obsidian is covered by the [manual checklist](manual-test-checklist.md), not here.

## Layers and dependency direction

```
main.ts                      lifecycle only: builds, registers, tears down
  compose.ts                 composition root (the only place that names concrete classes)
    composeApi.ts            sub-root: PublicApi + UriHandler
    composeKeyboard.ts       sub-root: inline suggest engine + per-type commands
    composeLogs.ts           sub-root: log type store, registry and porter
  ui/  editor/  api/         Obsidian-facing shells: modals, settings tab, EditorSuggest, URI/API
  commands/                  one class per palette command, plus EntityCreator
  services/                  rules and workflows: registry, repository, sync, migration
  ports/                     small interfaces (FileReader, FileWriter, TemplateEngine, Notifier ...)
  adapters/                  implementations of ports (vault gateway, Templater, notifier)
  domain/                    EntityType, Schema, SchemaDiff, property types: pure values
```

Dependencies point downward and inward. Checked against imports:
- Only `main.ts`, `compose.ts`, `adapters/ObsidianNotifier.ts`, `editor/InlineEntitySuggest.ts` and files under `ui/` import `obsidian`. `domain/`, `services/`, `commands/` and `ObsidianVaultGateway` do not; the gateway takes a structural host instead (`src/adapters/ObsidianVaultGateway.ts:28-40`).
- `commands/` reaches the UI only through the interfaces in `src/ui/contracts.ts` and `CommandContext` (`src/commands/CommandContext.ts`). Services import neither `ui/`, `commands/` nor `adapters/`.
- Services talk to the vault through ports, so tests use fakes (`tests/fakes`).

## Composition roots

`SchemaManagerPlugin.onload` (`src/main.ts:14-48`) creates a `SettingsStore`, calls `compose(app, getSettings, watchSettings, updateSettings)` and wires the result:

| Step | Source |
| --- | --- |
| `api` property for other plugins | `main.ts:22` |
| commands, URI handler, automation, type commands, inline suggest, settings tab | `main.ts:23-41` |
| load schema files after the vault index is ready | `main.ts:43-47` |

`compose` (`src/compose.ts`) builds every adapter and service once and assembles one `CommandContext`. It delegates to `composeApi` (public API and URI handler, permissions read from settings on each request) and `composeKeyboard` (inline suggest engine and per-type commands). A new service goes into `compose` and, if commands need it, into `CommandContext`.

## Who owns state

| State | Owner | Notes |
| --- | --- | --- |
| Entity types in memory | `SchemaRegistry` | `set` emits `types-changed`, and `schema-changed` when the diff is non-empty; `load` emits `types-loaded`. The registry also holds the `entitiesRoot` setting: `setRoot` re-places every type with `EntityType.withRoot`, so each stored type carries `root` and exposes `vaultFolder` (`<root>/<folder>`), the one place the root is applied. `folderFor`, `owns`, `effectiveBasePath`, listing, base filters and the mention resolver all read it; the stored `folder` stays root-relative. `compose` calls `setRoot` at start and on every settings change (`src/services/SchemaRegistry.ts`, `src/domain/EntityType.ts`) |
| Entity types on disk | `SchemaStore` | one file per type under `.schema-manager/schemas` (`SchemaStore.ts:10`), via the hidden-file port |
| Settings | `SettingsStore` | validated by `loadSettings`, saved before it becomes visible |
| Generated-base hashes | `BaseHashStore` | `.schema-manager/bases.json` (`services/bases/BaseHashStore.ts:3`) |
| Migration undo data (newest record only) | `UndoLog` | written before notes are edited ([ADR 0004](decisions/0004-migration-safety.md)) |
| Log types in memory | `LogTypeRegistry` | emits `log-types-loaded` and `log-types-changed` (`src/services/LogTypeRegistry.ts`) |
| Log types on disk | `LogTypeStore` | one JSON file per type under `.schema-manager/logtypes` (`LogTypeStore.ts:7`), via the hidden-file port; files that fail to parse are reported at startup, not loaded ([ADR 0007](decisions/0007-log-types.md)) |
| One schema edit at a time | `EditLock` | shared by the edit and manage commands |
| Dialog form and picker state | `src/ui/state/*` | DOM-free classes (`FormState`, `PickerState`, `QuickCreateState`, `SchemaDraft`, `FolderField`, `OptionalPathField`); modals only render them |
| Handlers | `EventBus` | typed; a throwing handler never stops others (`EventBus.ts`) |

`MentionResolver` finds the entities a text names (whole-word name and alias matches) by listing only the schemas' own folders; `PublicApi.resolveMentions` uses it.

Notes themselves are never cached: `EntityRepository` reads and writes them through ports on each call.

## Create path

```
command / inline suggest / URI / API
        |
   EntityCreator.create(type, name)            src/commands/EntityCreator.ts
        |-- type has templatePath?  TemplateSync.renderNew -> TemplateEngine.render
        |                           (failure: nothing is created, user is told)
        |-- type has properties?    dialogs.edit.edit(type)  (cancel: returns undefined)
        |-- EntityRepository.create(type.id, name, content)
        '-- frontmatter.update: add type key if the template lacked it, then the form values
```

`ConfiguredTemplateEngine` (`compose.ts`) picks the built-in or Templater engine from the current setting on each render. `TemplaterEngine` falls back to the built-in result when Templater is missing or fails ([ADR 0003](decisions/0003-templater-api.md)). If only saving values fails, the note exists and `valuesSaved` is false. The public API and URI use `TemplateSync` and `EntityRepository` through `PublicApi` rather than `EntityCreator`.

## Log types

A second schema layer next to entity types: a log type describes one list line, not a note ([ADR 0007](decisions/0007-log-types.md)). It has no migration, folder or note.

| Object | Role | Source |
| --- | --- | --- |
| `LogType` | id, name, task flag, optional date field, field schema | `src/domain/logs/LogType.ts` |
| `LogLineFormatter`, `LogFieldCodec`, `LogDateRule` | build a line `- [ ] desc [logType:: id] [field:: value]` from values; resolve its date (own date field, inline `[date::]`, ISO `YYYY-MM-DD.md` note name, else a written `[date::]`) | `src/domain/logs/` |
| `LogLineParser`, `LogLineValidator` | read a line back and check it against its type | `src/domain/logs/` |
| `LogTypeJson`, `LogTypeStore`, `LogTypeRegistry`, `LogTypePorter` | serialize, persist, hold and export/import types | `src/services/`, `src/domain/logs/logTypeJson.ts` |
| `LogLineInserter` | puts a line at the cursor through the `LineInserter` port; with no active editor it copies to the clipboard | `src/services/LogLineInserter.ts` |
| `LogLineScanner` | finds log lines in note text, skipping frontmatter and fenced code | `src/services/LogLineScanner.ts` |
| `LogQueryBuilder`, `LogQueryCopier` | Dataview query text for a type, copied to the clipboard | `src/services/` |
| `LogLineApi` | format and append for `PublicApi` and the URI `log` op; the only place that checks the target note | `src/api/LogLineApi.ts` |
| Commands | **Insert log line** (`insert-log-line`) and **Validate log lines** (`validate-log-lines`, read-only) | `src/commands/` |
| UI | `LogLineModal`, `LogTypeEditorModal`, `LogTypesSection` in the settings tab; form state in `src/ui/state/` | `src/ui/` |

Entity types and log types share the property type registry. Nothing in the log layer writes a note except `LogLineApi.append` (append to an existing note) and the inserter (editor cursor).

## Schema-change flow

```
edit command -> EntityTypeEditing (validate, migrate notes, save)   [ADR 0005]
   -> SchemaRegistry.set(type)
        |-- emit types-changed -> TypeCommandPruner.prune, TypeCommandSync.sync
        '-- emit schema-changed (only if SchemaDiff is non-empty)
               -> SchemaChangeAutomation.handle        src/services/SchemaChangeAutomation.ts
                    |-- syncTemplatesOnChange && templatePath  -> TemplateSync.sync
                    '-- regenerateBasesOnChange && effectiveBasePath -> BaseGenerator.generate
```

Both follow-ups are gated by settings read at event time and report problems through the notifier instead of throwing. `TemplateSync` rewrites only the block between `# schema-manager:start` and `# schema-manager:end`. `BaseGenerator` overwrites only when the file still matches the recorded hash; otherwise it writes `<name>.generated.base` ([ADR 0002](decisions/0002-base-format.md)).

## Commands: registration and cleanup

- `CommandRegistry.commands()` lists the fixed commands; `register(host)` calls `addCommand` for each and routes errors to the notifier (`src/commands/CommandRegistry.ts`). Obsidian drops these on unload.
- Opt-in "Create <Type>" commands are dynamic. `composeKeyboard.startTypeCommands` syncs once, then re-syncs on `types-loaded`, `types-changed` and every saved settings change; `TypeCommandPruner` drops opted-in ids of removed types. It returns a stop function that unsubscribes and calls `TypeCommandSync.clear()` (`src/composeKeyboard.ts:55-69`). `main.ts` passes it to `this.register`, as it does `automation.start()`.
- Settings tab, `registerEditorSuggest` and `registerObsidianProtocolHandler` are cleaned up by Obsidian.

## Inline editor suggest

`InlineEntitySuggest` (`src/editor/`) is a thin `EditorSuggest`: it asks `InlineSuggestEngine.locate` for a match on the text before the cursor, and `suggest` / `apply` for items and insertion. The engine (obsidian-free) reads the trigger from settings on every use and creates entities through the shared `EntityCreator`. See [keyboard](keyboard.md) and [ADR 0006](decisions/0006-keyboard-entry.md).

## Settings

`settingsVersion` is 3 (`src/settings.ts:1`). `loadSettings` validates field by field, falls back to defaults, and migrates version 0 (`typeKey` to `entityTypeKey`) in `migrate` (`settings.ts:79-88`). `SettingsStore.update` serializes writes on a promise queue, accepts a patch or a function of the latest state, persists, then updates memory and notifies subscribers (`SettingsStore.ts`). Services take `() => settings` getters, so changes apply without reload. Option list: [settings](settings.md). The tab is a list of `SettingsSection`s built by `createSettingsSections`.

## URL and plugin.api

`obsidian://schema-manager?op=pick|open|schema|create|log` is parsed by `parseUriRequest` (`src/api/UriHandler.ts:34-63`); only `create` and `log` change notes and are gated by `allowUriMutations` and `confirmUriMutations`. `plugin.api` is the `PublicApi` instance set in `onload`. Parameters, results and gating: [automation](automation.md).

## Where to add things

- **A command:** write a class in `src/commands/` implementing `Command` (id, name, `run`), take what it needs from `CommandContext`, add it to `CommandRegistry.commands()`, add a manual check. Ids are stable once released.
- **A modal:** put logic that needs no DOM in `src/ui/state/`, the Obsidian view in `src/ui/`, an interface in `src/ui/contracts.ts`, construct it in `ObsidianDialogs`, and expose it on `CommandContext.dialogs`.
- **A settings option:** field, default and validation in `src/settings.ts`, a control in the matching `src/ui/settings/*Section.ts`, and a row in [settings](settings.md).
- **An event:** add a line to `SchemaManagerEvents` in `EventBus.ts`; emit from a service.
- **A port or adapter:** interface in `src/ports/`, implementation in `src/adapters/`, wire in `compose.ts`.

## Related

[ADR index](decisions/README.md), [automation](automation.md), [keyboard](keyboard.md), [settings](settings.md), [manual checklist](manual-test-checklist.md).
