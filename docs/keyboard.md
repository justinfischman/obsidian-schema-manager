# Keyboard entry

Everything can be done from the keyboard. This page describes what the code does today. Sources: `src/editor/`, `src/services/InlineEntityParser.ts`, `src/services/InlineLogParser.ts`, `src/services/EntitySuggestions.ts`, `src/commands/`, `src/ui/ModalKeyboard.ts`. None of it has been tried in Obsidian yet (see the [manual test checklist](manual-test-checklist.md)).

## Inline syntax

In any note, type the trigger, an entity type, a colon and a name: `@@book:Dune`. A popup opens while you type.

- The trigger is **Inline trigger** in the settings (default `@@`; 2 to 4 characters, no spaces, none of `[`, `]` or `:`). It is read on every keystroke, so a change applies at once. An invalid value is not saved and the settings tab says why.
- The trigger must start the line or follow a character that is not a letter or digit, so `a@@b` does nothing.
- The type matches an entity type id or name, ignoring case: an exact match, or a prefix that only one type has. An unknown or ambiguous type shows no popup.
- Nothing is offered after a line break or once a `]]` follows the trigger.

### Popup items

| You have typed | Items |
| --- | --- |
| `@@` or `@@bo` (no colon yet) | Matching entity types (exact, then prefix, then contains). Choosing one completes it to `book:`. |
| `@@book:Du` | Existing entities of that type that match (exact, then prefix, then contains; at most 50), then a last item **Create "Du"**. |

Create is left out when the name is empty or an entity with exactly that name exists.

Choosing an existing entity replaces the typed text with a `[[path|name]]` link. Choosing Create makes the note through the shared create path (`EntityCreator`, also used by quick create and the per-type commands), then inserts the link.

### Popup keys

- Arrow keys move, **Enter** selects, **Esc** closes the popup and leaves what you typed as plain text. Keep typing and the list keeps filtering.
- The footer reads "↵ select" and "esc dismiss" (see limitations).

## Inline log lines

In any note, type the log trigger and the start of a log type: `!!exp`. A popup lists the log types whose id or name starts with the text (then those that contain it); with no text it lists all of them. No popup shows when no log types are defined.

- The trigger is **Log trigger** in the settings (default `!!`), with the same rules as the inline trigger: 2 to 4 characters, no spaces, none of `[`, `]` or `:`. It must also differ from the inline trigger and neither start with it nor be started by it. It is read on every keystroke. An invalid value is not saved and the settings tab says why.
- The trigger must start the line or follow a character that is not a letter or digit. There is no popup after a line break or inside a text closed by `]]`.
- Choosing a type opens the same **Insert log line** form as the command. Text after a complete type name fills the description: `!!expense Lunch at noon`.
- When you submit, the typed text is removed and the line is inserted as a line of its own where the trigger was (a new line first when text came before the trigger). If you cancel the form, the typed text stays as it was.
- Sources: `src/editor/InlineLogEngine.ts`, `src/editor/InlineLogSuggest.ts`, `src/services/InlineLogParser.ts`. Not yet tried in Obsidian.

## Quick create entity

Run **Quick create entity** from the command palette. Type `book:Dune` in the one input (no trigger).

- Arrow keys move the highlight (it wraps), **Enter** or **Tab** accepts the highlighted item, **Esc** cancels.
- Accepting a type completes it to `book:` and keeps the dialog open. Accepting an existing entity opens it. Accepting Create makes the note and opens it.
- Here the Create item is highlighted first when it is offered, so typing a new name and pressing Enter creates it.
- Bind a hotkey in **Settings → Hotkeys** (search "Quick create entity"). The settings tab also shows this tip under **Keyboard entry**.

## Open an entity type's base

Run **Open entity base** (`open-entity-base`) to choose an entity type from a list and open its base file; Esc cancels. Bind a hotkey in **Settings → Hotkeys** (search "Open entity base"). **Open base for this note's entity type** is unchanged.

## Commands for one type

The general **Create entity** command always exists. To get a **Create <Type name>** command for a type, turn on the toggle (tooltip "Add a create command") on its row in **Settings → Schema Manager → Entity types**. Such a command asks only for the name, then creates and opens the note. Each has its own id (`create-entity-<type id>`), so it can have its own hotkey. Turning the toggle off, deleting the type or unloading the plugin removes the command; renaming the type renames it. The list is saved as `typeCommandIds` ([settings](settings.md)).

## Modal shortcuts

| Modal | Keys |
| --- | --- |
| Entity picker (single) | Type to search, arrows move (arrow up on the first row returns to search), Enter chooses, Esc cancels. |
| Entity picker (multiple) | As above; Enter or Space toggles a row, **Ctrl+Enter** or **Cmd+Enter** confirms, Esc cancels. |
| Text area (import paste box) | **Ctrl+Enter** or **Cmd+Enter** submits, Tab reaches the buttons, Esc cancels. Plain Enter adds a line. |
| Schema editor | Tab moves between fields, **Ctrl+Enter** or **Cmd+Enter** saves, Esc cancels. |
| Entity edit form | Enter in a field saves, Tab moves, Esc cancels. |
| Prompt | Enter confirms, Esc cancels. |

Modals show a one-line hint at the bottom. The shortcut does not fire while a button has focus, so Enter on a button presses it.

## Known limitations (current behavior)

- The popup footer is drawn by Obsidian as the pairs "↵ select" and "esc dismiss".
- In the inline popup, Enter picks the first item. The Create item is not preselected, so for a new name move down to it first. (Quick create does preselect it.)
- The Create label uses straight quotes: Create "Dune".
- If the text on the line changes while the note is being created, the note is still created but no link is inserted; a notice says so.
