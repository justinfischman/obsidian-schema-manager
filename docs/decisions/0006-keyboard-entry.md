# 0006: Keyboard entry through an inline trigger and opt-in commands

Status: accepted (2026-11-06)

## Context
Creating or linking an entity needed the mouse or several dialogs. Writers want to stay in the note and type.

## Decision
- Inline syntax `<trigger><type>:<name>` (default `@@book:Dune`) handled by an editor suggest (`src/editor/`). The trigger is the `inlineTrigger` setting (2 to 4 characters, no whitespace, none of `[ ] :`), read on every keystroke. Items: types, then existing entities, then Create. Esc closes the popup and leaves the text.
- One create path (`EntityCreator`) serves the popup, **Quick create entity** and the per-type commands.
- **Quick create entity** is a single `type:name` input. The general create command stays.
- Per-type **Create <Type name>** commands exist only for types in `typeCommandIds`, so the command palette is not flooded. `TypeCommandSync` adds and removes them when the list or types change and on unload.
- Modals use `ModalKeyboard`: a hint footer, Enter in single-line inputs, Ctrl/Cmd+Enter in multi-line or long forms.

## Consequences
- Settings version 3 adds `inlineTrigger` and `typeCommandIds`.
- If the line changes while a note is created, the note exists but no link is inserted.
- Known gaps: inline Enter picks the first item rather than Create; default create ignores `templatePath`.
