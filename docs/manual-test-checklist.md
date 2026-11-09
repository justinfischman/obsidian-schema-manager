# Manual test checklist

Automated tests use fakes; none of the items below has been tried in Obsidian yet. Use a copy of a vault. Build with `npm run build`, copy `main.js`, `manifest.json` and `styles.css` to `<Vault>/.obsidian/plugins/schema-manager/`, then reload and enable the plugin (minimum Obsidian 1.10.0).

## Keyboard entry ([keyboard](keyboard.md))
- [ ] In a note, type `@@book:Dune` (with a `book` type): the popup lists matching books and a last item Create "Dune"; the footer shows the "↵ select" and "esc dismiss" pairs.
- [ ] Type `@@bo`: types are listed; Enter completes to `book:` and the popup continues with names.
- [ ] Esc closes the popup and leaves the typed text; typing again filters again.
- [ ] Enter on an existing entity inserts a `[[path|name]]` link; Enter on Create makes the note and inserts the link.
- [ ] Known: Enter picks the first item, not Create (move down to it); text edited during create means no link is inserted.
- [ ] `a@@book:x`, an unknown type and `@@book:x]]` show no popup.
- [ ] With log types defined, type `!!` in a note: a popup lists the log types; `!!exp` narrows it; tap or press enter on one and the Insert log line form opens (also on a phone).
- [ ] `!!expense Lunch at noon` opens the form with the description filled; submitting removes the typed text and inserts the line on a line of its own where the trigger was (after text typed before it too). Cancelling the form leaves `!!expense Lunch at noon` as typed.
- [ ] With no log types, `!!` shows no popup. `a!!`, `!!` after a line break and `[[x!!y]]` show none either.
- [ ] Settings → Keyboard entry → Log trigger: change to `;;` and `;;exp` works at once; `!`, `a b` and `a:` are rejected with a message and not saved.
- [ ] Setting the Log trigger to the Inline trigger (or `@@@`) is rejected with a message, and so is setting the Inline trigger to the Log trigger.
- [ ] Settings → Keyboard entry → Inline trigger: change to `;;` and `;;book:Dune` works at once; `@`, `a b` and `a:` are rejected with a message and not saved.
- [ ] **Quick create entity**: type `book:Dune`, Enter creates and opens the note; a new name has Create highlighted; Esc cancels; an existing name opens it; Tab on a type completes `book:`.
- [ ] Bind a hotkey to **Quick create entity** in Settings → Hotkeys and run it.
- [ ] **Open entity base**: pick a type and its base opens; Esc opens nothing; a type without a base path shows "<Type> has no base path".
- [ ] Settings → Entity types: turn a type's toggle on; **Create <Type name>** appears in the palette without a reload, asks only for a name, creates and opens the note. Turn it off: the command disappears. Reload: the state persists.
- [ ] Modal keys: multi picker (Enter or Space toggles, Ctrl/Cmd+Enter confirms, Esc cancels); TextAreaModal (Ctrl/Cmd+Enter submits, Enter adds a line); SchemaEditorModal (Ctrl/Cmd+Enter saves, Tab order, Esc cancels); focus lands in the first field; nothing needs the mouse.
- [ ] A type with a `templatePath`: create a note with **Create entity** (and `@@type:Name`): the note has the template's content, the entered property values and the type key. Rename the template file: creating shows a message and makes no note.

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
- [ ] After two migrations, `.schema-manager/migrations` holds one file (the newest); no `.schema-manager/backups` folder exists (delete a leftover one by running a migration).
- [ ] **Clear migration history** asks to confirm, then empties `.schema-manager/migrations`; **Undo last migration** then reports nothing to undo.
- [ ] Comment preservation: YAML comments in a note's frontmatter survive an update and a migration.
- [ ] Schema edit with an invalid schema leaves notes and schema unchanged.

## Settings tab
- [ ] Set **Entities folder** to `Notes`: **Create** an entity of a type with folder `People`; the note lands in `Notes/People/`, and the type's row shows `Notes/People`.
- [ ] Notes that existed before changing **Entities folder** are not moved, and no template or base is rewritten until you regenerate or sync.
- [ ] Entering `../x`, `/x` or `.schema-manager` in **Entities folder** shows a reason and is not saved; clearing it (blank) restores the unchanged vault-root behavior without a restart.
- [ ] Every option persists across reload; an older `data.json` with `typeKey` migrates.
- [ ] Reset to defaults restores options and leaves entity types alone.
- [ ] Clipboard export: paste into a text editor and check it is valid JSON; import the same text on a clean vault; a damaged paste imports nothing.
- [ ] FolderSuggest: the schema editor's folder field suggests folders and rejects invalid paths.
- [ ] TextAreaModal (import paste box): accepts a large paste, Cancel changes nothing.

## URI handler ([automation](automation.md))
- [ ] Mutations off (default): `obsidian://schema-manager?op=create&type=<id>&name=Test` shows the "turned off" notice and creates nothing.
- [ ] Mutations on, confirm on: the dialog appears; Decline creates nothing; Allow creates and opens the note.
- [ ] Mutations on, confirm off: the note is created without a dialog.
- [ ] Read-only actions (`pick`, `open`, `schema`) work with mutations off; missing parameters and unknown types show a notice.
- [ ] Toggling the setting takes effect without reloading the plugin.
- [ ] `app.plugins.plugins['schema-manager'].api.getSchema('<id>')` works from the developer console.

## Log types ([ADR 0007](decisions/0007-log-types.md))
- [ ] **Settings → Log types → Add log type**: create an `expense` type (task lines on, a number `cost`, a checkbox `paid`). The editor shows the three warnings (new lines only, no migration or backup, task option fixed).
- [ ] **Insert log line** with the cursor in a note: the form opens, and the line `- [ ] desc [logType:: expense] [cost:: 42]` appears at the cursor. An unchecked `paid` is omitted; checked writes `[paid:: true]`.
- [ ] With text selected, **Insert log line** keeps the selected text and puts the line on a new line after it.
- [ ] In a note named `YYYY-MM-DD.md` no `[date::]` is added; in another note one is written. Inserting never creates a note or folder.
- [ ] With no editor open (for example only the graph view), **Insert log line** copies the line to the clipboard and shows a notice.
- [ ] Shortcut or browser: `obsidian://schema-manager?op=log&type=expense&text=Lunch&cost=12&note=Daily/2026-11-08.md` with mutations off is refused; on with confirm shows the dialog; Allow appends the line to the existing note.
- [ ] A link with a missing note, a `.json` path, a hidden-folder path or a `..` path is refused and creates nothing.
- [ ] A list field set as `people=A\,B,C` through a link gives two items (`A,B` and `C`).
- [ ] **Validate log lines** reports a hand-edited bad line (unknown field, bad number, wrong type id) and changes no note; with none bad it reports "no problems".
- [ ] Unverified: **Copy query** on a type with a person and an amount field copies Dataview blocks; paste them into a note and confirm each renders in Dataview (`FLATTEN file.lists`, `L.key` inline fields, grouping on a combined key). Fix `LogQueryBuilder` if Dataview rejects a form.
- [ ] Export, then import in another vault: log types come back; a corrupt log type file in `.schema-manager/logtypes/` is reported at startup and the others load.

## Schema editor paths
- [ ] Edit an entity type, type `Library/Books.base` in **Base path** and save: the file appears and **Open entity base** opens it; an unsafe path such as `../x` shows an inline message and blocks save; Tab reaches both path fields and Ctrl/Cmd+Enter saves.
- [ ] Edit an entity type with a blank **Base path**: the placeholder shows `<folder>/<Type name>.base` and follows the folder field; saving creates that file, and **Open entity base** opens it.

## Verify in Obsidian before release
The full lists are in [ADR 0002](decisions/0002-base-format.md) and [ADR 0003](decisions/0003-templater-api.md); the ADRs stay drafts until these pass. The items above for RunMode, column ids, sort, comments and base edits are the others. Not listed above:
- [ ] Templater's own creation triggers (`trigger_on_file_creation_mode`, `folder_templates`) do not render a created note twice.
- [ ] Right after startup, creating an entity with Templater enabled renders or shows the "still loading" notice, never an error.
- [ ] After editing a generated base in the UI and changing the schema, a `<name>.generated.base` file appears next to it.
- [ ] Selecting **New** in a generated base creates the note in the type's folder and the new note appears in the base (the `file.inFolder` filter).
- [ ] A type key with a space or dot still filters correctly in the generated base (`note["my key"]`).
- [ ] `tp.file.title` renders the template's name, not the new note's (known limitation); decide if that is acceptable.

## Mobile
- [ ] The plugin loads on iOS or Android (`isDesktopOnly` is false); modals fit the screen; clipboard export and import work; the picker is usable by touch.

## Large vault
- [ ] With about 5,000 notes: startup is not noticeably slower, the picker opens quickly, and a rename migration completes in batches without freezing the app.

## Log types
- [ ] In a log type editor, turn on **Allow several values** for an entity reference field and a text field; **Insert log line** shows a search box with removable chips (type to filter, pick to add, Backspace or the x to remove) and a comma-separated box, and the line contains `a, b` lists.
