import type { FrontmatterValue } from '../PropertyDefinition';
import type { PropertyTypeRegistry } from '../properties/PropertyTypeRegistry';
import type { ValidationError } from '../Schema';
import { LogDateRule } from './LogDateRule';
import { LogFieldCodec } from './LogFieldCodec';
import { LogLineParser } from './LogLineParser';
import { LOG_DATE_KEY, LOG_TYPE_KEY, type LogType } from './LogType';
import { collapseNewlines, type LogValues } from './LogValues';

export interface LogLineInput {
	readonly description: string;
	readonly values: LogValues;
	/** Date to write as `[date:: ...]` when neither the type's date field nor the note supplies one. */
	readonly date?: string;
	/** Date of the note the line goes into (`isoDateFromFileName`); then no `[date::]` is written. */
	readonly noteDate?: string;
	/** Task types only: write `- [x]` instead of `- [ ]`. */
	readonly checked?: boolean;
}

export type FormatResult =
	| { readonly ok: true; readonly line: string }
	| { readonly ok: false; readonly errors: readonly ValidationError[] };

/**
 * Builds a log line: `<prefix><description> [logType:: id] [date:: ...] [field:: value]... #tag`.
 * Anything that cannot be written faithfully is reported as an error and no line is produced;
 * only line breaks are changed (collapsed to a space). The description is written verbatim, so a
 * description the parser would not read back unchanged (for example one containing `[key:: v]`, or
 * `[ ] ` at the start of a non-task line) is an error on `description`.
 */
export class LogLineFormatter {
	constructor(private readonly registry: PropertyTypeRegistry) {}

	format(type: LogType, input: LogLineInput): FormatResult {
		const errors: ValidationError[] = [];
		const description = collapseNewlines(input.description).trim();
		if (description === '') errors.push({ key: 'description', message: `${type.descriptionLabel} is required` });
		for (const key of Object.keys(input.values)) {
			if (type.field(key) === undefined) errors.push({ key, message: `Unknown field "${key}"` });
		}

		const segments: string[] = [];
		const coerced: Record<string, FrontmatterValue> = {};
		for (const definition of type.schema.properties) {
			const codec = new LogFieldCodec(definition, this.registry);
			const result = codec.coerce(input.values[definition.key]);
			if (!result.ok) {
				errors.push({ key: definition.key, message: result.reason });
				continue;
			}
			coerced[definition.key] = result.value;
			if (definition.required && codec.isEmpty(result.value)) {
				errors.push({ key: definition.key, message: `${definition.label} is required` });
				continue;
			}
			const encoded = codec.encode(result.value);
			if (!encoded.ok) errors.push({ key: definition.key, message: encoded.reason });
			else if (encoded.text !== null) segments.push(`[${definition.key}:: ${encoded.text}]`);
		}

		const rule = new LogDateRule(type.dateKey);
		const date = rule.resolve({ own: rule.ownDate(coerced), noteDate: input.noteDate, fallback: input.date });
		if (date.kind === 'invalid') errors.push({ key: LOG_DATE_KEY, message: date.message });
		if (errors.length > 0) return { ok: false, errors };

		const head = `[${LOG_TYPE_KEY}:: ${type.id}]`;
		const dateSegment = date.kind === 'fallback' ? [`[${LOG_DATE_KEY}:: ${date.date}]`] : [];
		const tag = type.tag === '' ? [] : [type.tag];
		const body = [description, head, ...dateSegment, ...segments, ...tag].join(' ');
		const line = `${type.prefix(input.checked === true)}${body}`;
		const problem = this.descriptionProblem(line, type, description);
		if (problem !== undefined) return { ok: false, errors: [{ key: 'description', message: problem }] };
		return { ok: true, line };
	}

	/** Reads the line back; the description must survive and must not look like a field or a checkbox. */
	private descriptionProblem(line: string, type: LogType, description: string): string | undefined {
		const parsed = new LogLineParser().parse(line);
		const expectedPrefix = type.isTask ? 'task' : 'bullet';
		if (parsed.description === description && parsed.logTypeId === type.id && parsed.prefix === expectedPrefix) {
			return undefined;
		}
		return `${type.descriptionLabel} cannot contain "[key:: value]" text or start with a checkbox`;
	}
}
