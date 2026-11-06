# Manual test checklist

Automated tests use fakes; none of the items below has been tried in Obsidian yet. Use a copy of a vault. Build with `npm run build`, copy `main.js`, `manifest.json` and `styles.css` to `<Vault>/.obsidian/plugins/schema-manager/`, then reload and enable the plugin (minimum Obsidian 1.10.0).

## Templater
- [ ] Templater enabled: create an entity from a template with `<% %>` tags; the tags render.
- [ ] Templater disabled or not installed: create works with the built-in engine; one notice says dynamic tags were left unrendered.
- [ ] Settings → Templates → engine "Always Templater" with Templater absent: the command does not fail.
- [ ] Template sync keeps `<% %>` text untouched and quoted in YAML values ([ADR 0003](decisions/0003-templater-api.md)).
- [ ] RunMode: confirm the value the plugin passes (default 0) renders templates correctly in the installed Templater version.

## Bases
- [ ] A generated `.base` opens in Obsidian 1.10+ with the expected columns; record the property column ids the file uses ([ADR 0002](decisions/0002-base-format.md)).
- [ ] Sort: the `sort` key in the generated file actually sorts the view (unverified in the ADR).
- [ ] Edit a generated base, then change the schema: the edit is not overwritten.

## Schema and notes
- [ ] Rename, add, remove and retype a property on a few notes; preview shows the right counts; destructive ones ask for confirmation.
- [ ] **Undo last migration** restores the notes and the schema; restart Obsidian first to check the record survives.
- [ ] Comment preservation: YAML comments in a note's frontmatter survive an update and a migration.
- [ ] Schema edit with an invalid schema leaves notes and schema unchanged.

## Settings tab
- [ ] Every option persists across reload; an older `data.json` with `typeKey` migrates.
- [ ] Reset to defaults restores options and leaves entity types alone.
- [ ] Clipboard export: paste into a text editor and check it is valid JSON; import the same text on a clean vault; a damaged paste imports nothing.
- [ ] FolderSuggest: the schema editor's folder field suggests folders and rejects invalid paths.
- [ ] TextAreaModal (import paste box): accepts a large paste, Cancel changes nothing.

## URI handler ([automation](automation.md))
- [ ] Mutations off (default): `obsidian://schema-manager?action=create&type=<id>&name=Test` shows the "turned off" notice and creates nothing.
- [ ] Mutations on, confirm on: the dialog appears; Decline creates nothing; Allow creates and opens the note.
- [ ] Mutations on, confirm off: the note is created without a dialog.
- [ ] Read-only actions (`pick`, `open`, `schema`) work with mutations off; missing parameters and unknown types show a notice.
- [ ] Toggling the setting takes effect without reloading the plugin.
- [ ] `app.plugins.plugins['schema-manager'].api.getSchema('<id>')` works from the developer console.

## Mobile
- [ ] The plugin loads on iOS or Android (`isDesktopOnly` is false); modals fit the screen; clipboard export and import work; the picker is usable by touch.

## Large vault
- [ ] With about 5,000 notes: startup is not noticeably slower, the picker opens quickly, and a rename migration completes in batches without freezing the app.
