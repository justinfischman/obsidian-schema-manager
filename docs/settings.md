# Settings

Open **Settings → Community plugins → Schema Manager**. Settings are stored in the plugin's `data.json` (settings version 3). Invalid or missing values fall back to the defaults; an older file with a `typeKey` field is migrated to `entityTypeKey`. Source: `src/settings.ts`.

| Section | Option | Default | Effect |
| --- | --- | --- | --- |
| Status | (read only) | | Number of entity types and whether Templater is enabled. |
| General | Version, Entity type key | | Display only. The key is `entityType` and cannot be edited, because the repository and schema editor use it directly. |
| Entity types | list | | Edit an entity type, or add one. Each row has a toggle ("Add a create command") that adds a **Create <Type name>** command for that type. Stored as `typeCommandIds`, a list of type ids; default none. Unknown or duplicate ids are dropped on load. See [keyboard](keyboard.md). |
| Entity types | Entities folder | blank (vault root) | Vault folder that contains every entity type folder. A type's effective folder is `<Entities folder>/<type folder>`; blank leaves type folders as stored. Takes effect immediately, with no restart. Existing notes are not moved and templates and bases are not regenerated when it changes (run **Regenerate bases** and **Sync templates** afterwards if wanted). Stored schema folders stay relative to this folder, so exported schemas stay portable. Must be a plain vault-relative folder: no `..`, no leading `/` or backslash, not inside `.schema-manager` or the Obsidian configuration folder; trailing slashes are removed. An invalid value is not saved (the tab shows why) and a stored invalid value falls back to blank. Stored as `entitiesRoot`. |
| Keyboard entry | Inline trigger | `@@` | Text that starts inline creation, as in `@@book:Dune`. 2 to 4 characters, no whitespace, none of `[`, `]` or `:`. An invalid value is not saved (the tab shows why) and a stored invalid value falls back to `@@`. Stored as `inlineTrigger`. See [keyboard](keyboard.md). |
| Schema changes | Removed properties | Ask each time | What happens to a removed property's values in notes: ask, keep, or delete. |
| Schema changes | Notes per migration batch | 50 | Whole number above zero. Smaller batches use less memory. |
| Schema changes | Clear migration history | | Deletes the undo record kept for the last migration (after confirming). Notes are not changed, but that migration can no longer be undone. Only the newest record is kept; saving a completed migration deletes older ones. |
| Templates | Template engine | Use Templater when it is enabled | Also: always Templater, always the built-in engine. |
| Templates | Update templates when a schema changes | On | Syncs templates after a schema change. |
| Bases | Regenerate bases when a schema changes | On | Rewrites generated `.base` files after a schema change. |
| Import and export | Export / Import entity types | | Export copies all entity types and schemas to the clipboard as JSON. Import adds or overwrites types; it is validated and all-or-nothing, and it does not migrate notes. |
| Log types | Add log type, Edit, Copy query, Delete | | Log types describe one list line, such as an expense (see [ADR 0007](decisions/0007-log-types.md)). The editor sets name, ID, **Task lines** (fixed after creation), **Add tag**, an optional **Date field** and the fields. The editor warns that edits affect new lines only, that there is no migration and no backup, and that the task option is fixed. **Copy query** copies ready Dataview queries for the type to the clipboard; the query forms are not yet verified in Dataview. Types are stored in `.schema-manager/logtypes/` and included in schema export as an optional `logTypes` list (export version stays 1). Import rolls back if a log type fails to save. |
| Automation | Allow link actions that change notes | Off | Lets `obsidian://` links create notes or add log lines. See [automation](automation.md). |
| Automation | Confirm before running | On | Asks before a link creates a note or adds a log line. Disabled while the option above is off. |
| Advanced | Reset settings to defaults | | Restores every option. Entity types, schemas and notes are not touched. |

Not built yet: editable entity type key, an "open folder" button, file export.

## Entity type paths

In the schema editor, **Base path** (for example `Library/Books.base`) and **Template path** (for example `Templates/Book.md`) are optional. A blank **Template path** means none. A blank **Base path** means the default `<folder>/<Type name>.base` (for example `Books/Book.base`; `Book.base` at the vault root when the type has no folder), shown as the field's placeholder; type a path to override it. The default is computed, never stored or exported, and a type whose folder contains `{name}` or whose name is unusable as a file name has no default. Paths must be safe vault-relative paths. Saving a new or changed effective base path (including a default changed by a folder or name rename) writes the base file if it does not exist, and never overwrites a file you edited (a `.generated.base` copy is written instead). A base file left at a previous path is not removed. Existing types without a base path get their default base on the next schema change or **Regenerate bases**.
