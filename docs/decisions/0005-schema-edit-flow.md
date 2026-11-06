# 0005: A schema edit validates, then migrates, then saves

Status: accepted (2026-11-06)

## Context
Editing an entity type can rewrite many notes. If the schema were saved first, a failed migration would leave a schema that does not match its notes. If notes were migrated first and the save then rejected the schema, the notes would be changed for nothing.

## Decision
`EntityTypeEditing` (`src/commands/EntityTypeEditing.ts`) runs these steps in order:
1. The editor returns the edited schema, which is diffed against the stored one. An empty diff skips steps 2 to 4: with no metadata change (name, folder) it stops with "No changes to save", otherwise it goes straight to the save in step 5.
2. `schemaStore.validateForSave` checks everything `save` would reject, before any note is touched.
3. If the diff holds a migrating operation, the planner builds a plan and the preview dialog asks for confirmation. A declined preview ends the edit.
4. `MigrationRunner.run` migrates the notes and records `schemaBefore`, a snapshot of the previous schema file ([ADR 0004](0004-migration-safety.md)). A failed note stops the edit before the save.
5. `schemaStore.save` writes the schema, then `SchemaRegistry.set` replaces the type in memory. The registry emits `schema-changed` when the schema differs, so templates and bases follow.

Undo restores the notes, then the schema from `UndoRecord.schemaBefore` through `schemaStore.restore`. The saved schema and the notes therefore match after an undo.

## Consequences
- A validation failure or a failed migration leaves the stored schema unchanged.
- If the save fails after a successful migration, the notes stay migrated. The error names the migration record and tells the user to run **Undo last migration**.
- Operations that do not change notes skip the migration and go straight to the save.
