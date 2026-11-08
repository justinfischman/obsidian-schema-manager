# 0002: Generate `.base` files as plain YAML

Status: draft (2026-11-06)

## Context
The plugin should create an Obsidian Bases file listing the notes of one entity type, with the schema properties as columns. Sources: Obsidian Help "Bases syntax" (`obsidian-help/en/Bases/Bases syntax.md`, `Views.md`, `Functions.md`) and `obsidian-api/obsidian.d.ts` (`BasesConfigFile`, `BasesConfigFileView`, `BasesSortConfig`, all `@since 1.10.0`). A `.base` file is plain YAML with top-level keys `filters`, `formulas`, `properties`, `summaries` and `views`. Without a filter a base lists every file in the vault; there is no `from` or `source`.

## Decision
Write a `.base` file as YAML, with one filter per entity type and one view per layout.

Output of `BaseContentBuilder` for a `book` type with `author` and `status` properties (`src/services/bases/BaseContentBuilder.ts:13-35`; snapshot in `tests/services/BaseGenerator.test.ts:49`):

```yaml
filters:
  and:
    - 'entityType == "book"'
properties:
  note.author:
    displayName: "Author"
  note.status:
    displayName: "Status"
views:
  - type: table
    name: "Books"
    order:
      - file.name
      - note.author
      - note.status
```

The filter uses the configured type key (`entityType` by default). A key that is not a plain identifier is written as `note["my key"]`. A `file.inFolder("<type folder>")` filter is generated so the base's New button creates notes in the type's folder (UNVERIFIED in Obsidian; see the checklist). No `sort` key and no leading comment are generated; the draft proposed both.

Syntax:
- **Filters.** `filters` takes a string or an object with one of `and`, `or`, `not`, each holding a list of strings or nested objects. A view may add its own `filters`, which are ANDed with the global ones. Verified filter forms:
  - `file.hasTag("x")`
  - `file.inFolder("Folder")`
  - `file.hasLink(...)`
  - comparisons such as `status != "done"`
  - `file.hasProperty("name")` (from the Functions page)
  - Frontmatter match: `type == "book"`. A bare name is a `note.` property.
- **Properties.** Property ids are `note.<name>`, `file.<name>` or `formula.<name>`. A bare name means `note.`.
- **Columns.** `view.order` is the ordered list of column property ids. `properties.<id>.displayName` sets the column header.
- **Views.** Each entry needs `type` (`table`, `cards`, and others) and `name`. Optional keys are `filters`, `groupBy: {property, direction: ASC|DESC}`, `groupOrder`, `limit`, `order` and `summaries`.
- **Sort.** The typings define `BasesSortConfig = {property, direction: 'ASC'|'DESC'}`. UNVERIFIED: the view key `sort:` as a list of that shape. The docs describe sorting only in the UI, and no `.base` example was found. The generator therefore omits `sort` entirely (`BaseContentBuilder.ts:8`); views open in Obsidian's default order.

Generated marker. The format has no documented "generated" flag, so nothing is embedded in the file. As implemented (`src/services/BaseGenerator.ts:40-80`):
1. The plugin records an FNV-1a hash of what it wrote in `.schema-manager/bases.json` (not `data.json`; `BaseHashStore.ts:3`). It overwrites the base only when the on-disk content equals the recorded hash.
2. If the content differs, or no hash is recorded, the file counts as edited. The new content goes to `<name>.generated.base` (`siblingPath`), replaced on later runs only while it still matches its own recorded hash. If the sibling is edited too, nothing is written and the user is notified (`SchemaChangeAutomation.ts`).
3. No leading comment and no custom top-level key are written, so neither needs to survive an Obsidian save.

## Consequences
- Output is deterministic YAML, so it is simple to snapshot-test. Serialize with a YAML library, or hand-build with quoted strings, because filters and formulas are strings that contain quotes.
- The plugin depends on Obsidian 1.10.0 or later. Set `minAppVersion` to at least 1.10.0 (the API typings mark Bases as `@since 1.10.0`). `groupOrder` needs 1.14.3.
- Obsidian rewrites the file when a user edits the view, so overwrite-safety rests on the hash record, not on any in-file marker.
- `manifest.json` sets `minAppVersion` to 1.10.0. `groupOrder` is not generated.

## Verification status
Verified by code and tests (fakes, not Obsidian): deterministic output and quoting of awkward names and a custom type key; create, overwrite-when-unedited, sibling, edited-sibling, missing-hash and idempotent paths (`tests/services/BaseGenerator.test.ts:49-164`).

Still unverified in Obsidian. Do not mark this ADR accepted until the user has checked:
- [ ] A generated `.base` opens in Obsidian 1.10+ and shows the filter result and the columns `file.name` plus each `note.<key>` with its display name. Record the column ids Obsidian writes when you reorder a column.
- [ ] The filter `entityType == "<id>"` (bare name resolving to a note property) matches the typed notes; also try a type key with a space or dot (`note["my key"]`).
- [ ] The `sort:` shape (`property` + `direction`). Sort a view in the UI, read the saved YAML, and compare. Until then the generator emits no sort.
- [ ] Edit a generated base in the UI (this makes Obsidian re-save it), change the schema, and confirm a `.generated.base` sibling appears and the edited file is untouched.
- [ ] Whether Obsidian preserves YAML comments and unknown keys on save. Not needed by the current output; relevant only if a marker is added later.
- [ ] Optional: `file.hasProperty` on empty values, and tag filters against nested tags. Not used by the generator.
