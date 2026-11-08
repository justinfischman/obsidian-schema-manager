# 0004: Migrations record undo data before they edit

Status: accepted (2026-11-06)

## Decision
- A migration changes frontmatter only. For each batch it (1) saves the before-state of every touched key to `.schema-manager/migrations/<id>.json` with the batch listed in `pendingPaths`, and (2) edits the notes. The record is saved again, with `pendingPaths` cleared, after the batch.
- A schema edit stores a snapshot of the previous schema file (`schemaBefore`) in the record. Undo restores it after every note is restored, so the saved schema and the notes always match. Records without a snapshot restore notes only.
- Undo restores the recorded keys and their order. A failed undo stays retryable; `undoneAt` is set only when every note was restored.
- Operations in one diff are planned in order against a working copy of each note, so the preview matches what the runner does.
- A removed property follows a policy of keep or delete, resolved before planning. The `ask` setting is resolved by the UI.
- `BaseGenerator` and `TemplateSync` never overwrite user edits: a `.base` is replaced only when its hash matches the one stored in `.schema-manager/bases.json`, otherwise a `.generated.base` sibling is written. A template is rewritten only inside its marker block; damaged markers or a duplicate key stop the write.

## Why
A crash between an edit and its undo record would leave a changed note that cannot be restored. Saving first makes the worst case an unneeded undo entry, which restores the same state.

## Consequences
- The plugin does not back up notes. Only the newest completed migration's undo record is kept: saving a completed record deletes older ones and any leftover `.schema-manager/backups` folder. **Clear migration history** deletes all records.
- Undo and resume must go through `MigrationRunner` so they share its lock and change suppression.
- Property keys that are object-prototype names or YAML booleans or null (`__proto__`, `yes`, `on`, ...) are rejected.
