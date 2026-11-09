import type { LogType } from '../domain/logs/LogType';
import { LogDateRule } from '../domain/logs/LogDateRule';
import { LogFieldCodec } from '../domain/logs/LogFieldCodec';
import { LogLineFormatter } from '../domain/logs/LogLineFormatter';
import { splitItems, type LogFieldValue, type LogValues } from '../domain/logs/LogValues';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { LineInserter } from '../ports/LineInserter';
import { ApiError } from './ApiError';

/** Read access to log types. Satisfied by `LogTypeRegistry`. */
export interface ApiLogTypes {
	get(id: string): LogType | undefined;
	list(): readonly LogType[];
}

/** What a caller supplies for one log line. */
export interface ApiLogLineInput {
	/** The free text before the fields. */
	readonly description: string;
	/** Field values by key; list fields take an array of items. */
	readonly values: LogValues;
	/** `YYYY-MM-DD`, written as `[date::]` when neither the type's date field nor the note gives one. */
	readonly date?: string;
}

export interface LogLineApiDeps {
	readonly logTypes: ApiLogTypes;
	readonly propertyTypes: PropertyTypeRegistry;
	/** Where lines are written. Never creates a note. */
	readonly writer: LineInserter;
	/** Path of the note open in the editor; its name decides the line's date. */
	readonly activeFilePath: () => string | undefined;
}

/** Builds and writes log lines for the public API and the URI handler. No Obsidian types. */
export class LogLineApi {
	private readonly formatter: LogLineFormatter;

	constructor(private readonly deps: LogLineApiDeps) {
		this.formatter = new LogLineFormatter(deps.propertyTypes);
	}

	list(): readonly LogType[] {
		return this.deps.logTypes.list();
	}

	/** Validates like the form and returns the line. Writes nothing. */
	format(typeId: string, input: ApiLogLineInput, notePath?: string): string {
		const type = this.requireType(typeId);
		const path = notePath ?? this.deps.activeFilePath();
		const noteDate = path === undefined ? undefined : LogDateRule.isoDateFromFileName(path);
		const result = this.formatter.format(type, {
			description: input.description,
			values: input.values,
			...(input.date === undefined || input.date === '' ? {} : { date: input.date }),
			...(noteDate === undefined ? {} : { noteDate }),
		});
		if (!result.ok) throw new ApiError(result.errors.map((e) => e.message).join('; '));
		return result.line;
	}

	/**
	 * Writes the line to the end of `notePath`, which must exist, or without a path at the cursor of the
	 * active editor. Returns the line. Throws when the note is missing or no editor is active.
	 */
	async append(typeId: string, input: ApiLogLineInput, notePath?: string): Promise<string> {
		if (notePath !== undefined) LogLineApi.requireVisibleNotePath(notePath);
		const line = this.format(typeId, input, notePath);
		if (notePath !== undefined) {
			await this.deps.writer.appendToNote(notePath, line);
		} else if (!this.deps.writer.insertLineAtCursor(line)) {
			throw new ApiError('No note given and no active editor to add the line to');
		}
		return line;
	}

	/** Turns text field values, as a link supplies them, into form values: list fields split on unescaped commas. */
	valuesFromText(typeId: string, fields: Readonly<Record<string, string>>): LogValues {
		const type = this.requireType(typeId);
		const values: Record<string, LogFieldValue> = {};
		for (const [key, raw] of Object.entries(fields)) {
			const definition = type.field(key);
			const isList = definition !== undefined && new LogFieldCodec(definition, this.deps.propertyTypes).isList;
			values[key] = isList ? splitItems(raw) : raw;
		}
		return values;
	}

	/** Only Markdown notes outside hidden folders (`.obsidian/`, `.schema-manager/`) may be written; `..` is rejected, not resolved. */
	private static requireVisibleNotePath(path: string): void {
		if (!path.endsWith('.md')) throw new ApiError(`Cannot add the line: ${path} is not a Markdown note (.md)`);
		if (path.split('/').some((segment) => segment.startsWith('.'))) {
			throw new ApiError(`Cannot add the line: ${path} is in a hidden folder or uses a relative path segment`);
		}
	}

	private requireType(typeId: string): LogType {
		const type = this.deps.logTypes.get(typeId);
		if (!type) throw new ApiError(`Unknown log type "${typeId}"`);
		return type;
	}
}
