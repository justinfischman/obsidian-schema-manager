# Automation

Two surfaces let links and other plugins drive Schema Manager: an `obsidian://` URI and a JavaScript API. Neither has been tried in a running Obsidian yet (including `op=log` from a Shortcut) (see the [manual checklist](manual-test-checklist.md)).

## URI actions

Form: `obsidian://schema-manager?op=<action>&type=<entity type id>&...`. Parameter values must be URL-encoded. Source: `src/api/UriHandler.ts`. The operation goes in `op`, not `action`: Obsidian overwrites `action` with the handler name (`schema-manager`).

| `op` | Required parameters | Optional | What it does | Changes notes |
| --- | --- | --- | --- | --- |
| `pick` | `type` | `query` | Shows the entity picker for the type, prefilled and filtered by `query`, and opens the chosen note. | No |
| `open` | `type`, `name` | | Opens the entity whose name or alias matches exactly; a notice if none. | No |
| `schema` | `type` | | Opens the schema editor for the type. | No (editing is still confirmed in the editor) |
| `log` | `type`, `text` | `note`, `date`, any log field key | Adds a log line of the log type to the end of `note`, or at the cursor of the active editor when `note` is missing. `text` is the description. See Log lines below. | Yes |
| `create` | `type`, `name` | `templatePath` | Creates a note of the type (a taken name gets a numeric suffix) and opens it. `templatePath` is a vault template note whose rendered content becomes the note instead of the generated frontmatter; it must be a safe vault path (no `..`, no `.schema-manager`) and must exist, otherwise nothing is created. | Yes |

Missing `action` or a missing required parameter, an unknown action, or an unknown entity type produces an error notice; the handler never throws.

## Log lines

`op=log&type=<log type id>&text=<description>` adds a line such as `- [ ] Bought gift [logType:: expense] [cost:: 42]`. Every other parameter is read as a field value by key, except the reserved names `op`, `type`, `text`, `note`, `date`, `action` and `vault`; a log field with one of those keys cannot be set through a link. List fields take comma-separated values; escape a comma inside a value as `\,`.

- `note` must be an existing Markdown file (`.md`) outside hidden folders. A path with a dot-prefixed segment (including `..`) is rejected, and no note or folder is created.
- Without `note`, the line goes to the cursor of the active editor; with no editor it is an error.
- `date` (`YYYY-MM-DD`) is written as `[date::]` only when neither the type's date field nor an ISO-named note supplies a date.
- Values are validated like the form; an invalid line is refused with a notice.

## Gating of changes

Only `create` and `log` change notes. Permissions are read from settings on every request, so a change takes effect immediately.

| Allow link actions that change notes | Confirm before running | Result of `create` or `log` |
| --- | --- | --- |
| Off (default) | any | Refused with a notice pointing to the automation settings. |
| On | On (default) | A dialog asks "A link wants to create ... Allow it?" (for `log`: "A link wants to add the ... log line ..."); declining does nothing. |
| On | Off | Runs without asking. |

## Public API

Other plugins can reach it as `app.plugins.plugins['schema-manager'].api` once the plugin has loaded (it is `undefined` before then). Source: `src/api/PublicApi.ts`. The API is not gated by the automation settings; it is for code already running in your vault.

| Method | Returns | Notes |
| --- | --- | --- |
| `pickEntities(typeId, query = '')` | `Promise<EntityRef \| undefined>` | `undefined` when the picker is dismissed. |
| `createEntity(typeId, name)` | `Promise<EntityRef>` | Throws `ApiError` for an empty name or unknown type. Does not open the note. |
| `openEntity(typeId, name)` | `Promise<EntityRef>` | Opens the note; throws `ApiError` when none matches. |
| `getSchema(typeId)` | `EntityType` | Throws `ApiError` for an unknown type. |
| `listTypes()` | `readonly EntityType[]` | Every defined type. |
| `resolveMentions(text, typeIds?)` | `Promise<Mention[]>` | Entities named in `text`; see Scripting. Rejects for an unknown type id. |
| `listLogTypes()` | `readonly LogType[]` | Every log type with its schema. |
| `formatLogLine(typeId, input)` | `string` | The line the type would produce; validated like the form, writes nothing. Throws `ApiError` for an unknown type or invalid values. |
| `appendLogLine(typeId, input, notePath?)` | `Promise<string>` | Adds the line to the end of an existing `.md` note outside hidden folders, or at the active editor's cursor without `notePath`. Never creates a note or folder. Returns the line. |
| `appendLogLineFromText(typeId, text, fields, options?)` | `Promise<string>` | Like `appendLogLine` for text values as a link supplies them: list fields are comma-separated, `\,` escapes a comma. `options` is `{ notePath?, date? }`. |

`input` is `{ description, values, date? }`; `values` maps field keys to values and list fields take arrays.

Each `EntityType` has `folder` (the stored folder, relative to the **Entities folder** setting, and what schema export uses) and `vaultFolder` (the effective vault-relative folder where its notes live, `<Entities folder>/<folder>`; equal to `folder` when the setting is blank). Scripts that look for a type's notes should use `vaultFolder`. If the folder contains `{name}`, `vaultFolder` still contains the placeholder; `folderFor(name)` returns the folder for one entity.

## Scripting

Scripts (QuickAdd, Templater, Shortcuts) need only the schema definitions. `resolveMentions` reads each type's own folder and matches entity names and aliases as whole words, case-insensitively, ignoring terms under three characters. The longest match wins and matches never overlap. Each `Mention` has `typeId`, `ref`, `matched` (text as written), `start` and `end`.

```js
const api = app.plugins.plugins['schema-manager'].api;
const text = 'Lunch with annie in Paris';
// List the types: api.listTypes().map((t) => t.id)
const mentions = await api.resolveMentions(text); // or resolveMentions(text, ['person'])
let linked = text;
for (const m of [...mentions].sort((a, b) => b.start - a.start)) {
	const link = m.ref.toWikiLink(m.matched);
	linked = linked.slice(0, m.start) + link + linked.slice(m.end);
}
// linked: 'Lunch with [[People/Ann Lee|annie]] in [[Places/Paris|Paris]]'
```

## Security note

Any app or web page that can trigger an `obsidian://` link can run the read-only actions. Leave the mutation setting off unless you use automation that creates notes or adds log lines, and keep confirmation on when links come from sources you do not control. The plugin makes no network requests and touches only vault files.
