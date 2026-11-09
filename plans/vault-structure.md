# Personal vault structure: entity and log names

Draft for the phase 8 vault migration in `plans/log-types-plan.md`. Not final: the open questions at the bottom are the user's to answer. Source: advice from the vault-structure review in this session; items marked (inference) are not verified in code.

## Rule of thumb

- Entity type: you link to it repeatedly and want a page about it later. One note per entity.
- Log type: a one-line capture, doable in under five seconds. One list line, usually in a daily note.
- Plain note: a container for log lines (weekly planning, status updates). No schema.

## Entity types

| Name | Tier | Key properties |
|---|---|---|
| Person | start | |
| Event | start | |
| Place | start | |
| Project | start | status, dates |
| Group | start | members (several people) |
| Goal | start | status, target date |
| Organization | later | kind (select), url |
| Trip | later | start and end date, places |
| Book or media | later | author, status (select), rating |
| Routine | later | cadence (select) |

## Log types

`logType` ids are lowercase kebab-case. Task types render `- [ ] `, others `- `. The task flag is fixed when the type is created.

| Id | Tier | Task | Fields |
|---|---|---|---|
| `todo` | start | yes | project, due (date, the type's own date field), priority (select) |
| `gift-idea` | start | yes | people (several), cost (number), url |
| `idea` | start | no | area (select), project |
| `memory` | start | no | people (several), place, event |
| `followup` | start | yes | person, due (date) |
| `decision` | start | no | project, reasoning (text), review date |
| `journal` | start | no | mood (select), people |
| `intention` | later | open question | area (select), project |
| `other` | later | no | description only |
| `expense` | later | no | cost, people, event, category (select) |
| `win` | later | no | people |
| `question` | later | yes | project, area |
| `quote` | later | no | source (entity reference to a book), url |
| `health` | later | no | metric (select), value (number) |
| `read-later` | later | yes | url, area |
| `meeting` | later | no | people, project, event |

Example: `- [ ] Book venue [logType:: todo] [project:: [[Entities/Projects/Offsite|Offsite]]] [due:: 2026-11-20]`

## Purpose folders and notes

Plain notes that hold or surface log lines.

| Folder | Holds |
|---|---|
| `Daily/` | notes named `YYYY-MM-DD.md` (ISO), so each line takes its date from the filename |
| `Weekly/` | weekly planning |
| `Status/` | status updates |
| `Event plans/` | event planning (or an Event entity) |

## Layout

- Entities folder setting: `Entities`, giving `Entities/People`, `Entities/Events`, `Entities/Places`, `Entities/Projects` and so on. Set it before creating entities; existing notes are not moved.
- Purpose folders sit beside `Entities`.
- Link paths include the entities folder, e.g. `[[Entities/People/Aaron|Aaron]]` (inference).

## Dependencies

- Insert command, API and URI, settings UI, validator and Copy query are not built yet (phases 3 to 6). Lines can be written by hand until then (inference).
- Dataview for surfacing lines in purpose notes is unconfirmed in the vault.
- Editing a log type leaves old lines stale; there is no migration in v1. Settle fields before logging much.

## Open questions for the user

1. Is a Project long-lived, or just a tag on lines?
2. Which log types will be used weekly? Trim the list to those.
3. Should `intention` be a task?
4. Is Dataview installed in the vault?
5. What happens to the existing `gift`, `issue` and `topic` entity types (the plan converts them to log types in phase 8)?
