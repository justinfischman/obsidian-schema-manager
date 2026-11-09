# Schema Manager

An Obsidian plugin that treats groups of notes as entities (books, people, projects) that follow an editable schema. Change a schema and the plugin previews and applies the change to every affected note, with undo. It also keeps templates and `.base` files in step with the schema.

Status: early development (0.3.0). Most of it has automated tests but has not been tried in a running Obsidian; see the [manual test checklist](docs/manual-test-checklist.md). Requires Obsidian 1.10.0 or later (for Bases). Works on desktop and mobile. Templater is optional.

## Install (manual)

```bash
npm install
npm run build
```

Copy `main.js`, `manifest.json` and `styles.css` to `<Vault>/.obsidian/plugins/schema-manager/`, reload Obsidian, and enable **Schema Manager** in **Settings → Community plugins**.

## Quick start

1. Run the command **Manage entity types**, add a type (for example Book), and define its properties in the schema editor.
2. Run **Create entity** to make a note of that type, or **Open entity** to find one.
3. Edit the type later with **Edit entity type**. The plugin shows a preview before changing notes and asks to confirm destructive changes. **Undo last migration** restores both the notes and the schema.

Keyboard: type `@@book:Dune` in a note for a popup that links or creates the entity, or run **Quick create entity**. **Open entity base** opens the base of a chosen type. See [keyboard](docs/keyboard.md).

Log types: run **Insert log line** to add a typed list line (for example an expense) at the cursor, and **Validate log lines** to check existing ones; define types under **Settings → Schema Manager → Log types** ([ADR 0007](docs/decisions/0007-log-types.md)).

Other commands: **Insert entity link**, **Sync templates for all entity types**, **Regenerate bases for all entity types**, **Open base for this note's entity type**, **Validate all entities against their schemas**.

## Documentation

- [Keyboard entry](docs/keyboard.md)
- [Settings](docs/settings.md)
- [Architecture](docs/architecture.md)
- [Automation: URI actions and public API](docs/automation.md)
- [Manual test checklist](docs/manual-test-checklist.md)
- [Design decisions](docs/decisions/README.md) and the [changelog](CHANGELOG.md)

## Privacy

The plugin works offline on vault files only, makes no network requests and collects no data.

## Development

`npm run dev` (watch), `npm run build`, `npm run lint`, `npm test`. See [AGENTS.md](AGENTS.md).
