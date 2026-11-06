# Changelog

## Unreleased

- Scaffold: renamed plugin to Schema Manager (`schema-manager`, min app 1.9.0), Vite build and Vitest setup. See [ADR 0001](docs/decisions/0001-vite-build.md).
- Migration engine (not wired to the UI yet): rename, add, remove and retype operations with preview, batching, undo and optional backup. See [ADR 0004](docs/decisions/0004-migration-safety.md). Also template sync, `.base` generation that never overwrites your edits, and link formatting.
- Obsidian adapters (not wired to the UI yet): vault gateway, Templater integration with a built-in fallback, plugin detection. See [ADR 0003](docs/decisions/0003-templater-api.md).
- Commands and dialogs: open or create an entity, insert links, edit or add entity types with a migration preview and confirmation for destructive changes, sync templates, regenerate bases, validate entities and undo the last migration, which also restores the schema as it was before. Templates and bases update after a schema change.
- Decisions: `.base` generation format ([ADR 0002](docs/decisions/0002-base-format.md)) and Templater integration ([ADR 0003](docs/decisions/0003-templater-api.md)), both drafts. Bases needs Obsidian 1.10.0+, so the minimum app version rises from 1.9.0 to 1.10.0.
