# 0007: Log types as a second schema layer for list lines

Status: accepted (2026-11-08)

## Context
Some records are too small for a note: an expense, a workout, a mood. They are written as one list line, usually in a daily note, with inline fields. Entity types describe notes, so they do not fit.

## Decision
- A log type defines one line: `- [ ] desc [logType:: id] [field:: value]`. Task types start with `- [ ] `, others with `- `. The checkbox is fixed when the type is created.
- Log types are stored apart from entity types, one JSON file per type under `.schema-manager/logtypes/*.json` (`LogTypeStore`). Entity type files and the note-migration code are untouched.
- Fields reuse the property types of entity schemas. An unchecked checkbox field is omitted from the line; a checked one is written as `[paid:: true]`. Entity reference fields are written as `[[path|name]]` links.
- Date rules, first match wins: the type's own date field, an explicit `[date::]` on the line, the note name when it is an ISO `YYYY-MM-DD.md`, else a `[date:: YYYY-MM-DD]` field is written. Other note names are never parsed.
- Lines are written by **Insert log line** (cursor of the active editor; the clipboard when none is open), by `PublicApi` and by the URI `log` op. Writing never creates a note or a folder. The URI op and the API refuse non-Markdown paths and hidden folders.
- Dataview is optional. Lines are plain Markdown; **Copy query** only copies Dataview query text, and the plugin does not require Dataview to run.
- The Tasks plugin is not used. A log type is not always a task, its fields are typed and validated by the log type rather than by Tasks syntax, and depending on it would make a second plugin mandatory. Task log types still render a checkbox.
- **Validate log lines** checks every note against its type and is read-only.

## Consequences
- There is no migration and no backup. Editing a log type changes new lines only; lines already written stay as they are. The editor warns about this.
- A log type file that cannot be read is reported at startup and not loaded; the other types load.
- Schema export keeps `version: 1`. `logTypes` is an optional list, so files without it import unchanged.
- The Dataview query forms (`FLATTEN file.lists`, inline fields read as `L.key`, grouping on a combined key) are not verified against a real vault; see the manual checklist.
- URI `log` parameters `op`, `type`, `text`, `note`, `date`, `action` and `vault` are reserved, so a log field with one of those keys cannot be set through a link.
