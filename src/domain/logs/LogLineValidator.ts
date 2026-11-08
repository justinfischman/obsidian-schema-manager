import type { FrontmatterValue } from '../PropertyDefinition';
import { parseWikiLink } from '../properties/EntityReferencePropertyType';
import type { PropertyTypeRegistry } from '../properties/PropertyTypeRegistry';
import type { ValidationError } from '../Schema';
import { LogDateRule } from './LogDateRule';
import { LogFieldCodec } from './LogFieldCodec';
import type { ParsedLogLine } from './LogLineParser';
import { LOG_DATE_KEY, LOG_TYPE_KEY, type LogType } from './LogType';

export interface LogLineValidation {
	/** Coerced value of every schema field (the supplied text for fields that failed). */
	readonly values: Record<string, FrontmatterValue>;
	/** ISO date the line resolves to, when it has one. */
	readonly date?: string;
	readonly issues: readonly ValidationError[];
}

const ENTITY_REFERENCE_TYPE_ID = 'entityReference';

/** Checks a parsed line against its log type: type id, unknown and duplicate fields, values, links, date. */
export class LogLineValidator {
	constructor(private readonly registry: PropertyTypeRegistry) {}

	validate(parsed: ParsedLogLine, type: LogType, noteDate?: string): LogLineValidation {
		const issues: ValidationError[] = [];
		if (parsed.description === '') {
			issues.push({ key: 'description', message: `${type.descriptionLabel} is required` });
		}
		if (parsed.logTypeId !== type.id) {
			issues.push({ key: LOG_TYPE_KEY, message: `Expected log type "${type.id}"` });
		}
		this.checkKeys(parsed, type, issues);

		const values: Record<string, FrontmatterValue> = {};
		for (const definition of type.schema.properties) {
			const codec = new LogFieldCodec(definition, this.registry);
			const field = parsed.get(definition.key);
			const supplied = field === undefined ? undefined : codec.decode(field);
			if (field !== undefined && definition.typeId === ENTITY_REFERENCE_TYPE_ID) {
				for (const item of codec.isList ? field.items : [field.text]) {
					if (item !== '' && parseWikiLink(item) === null) {
						issues.push({ key: definition.key, message: `"${item}" is not a link like [[path|name]]` });
					}
				}
			}
			const result = codec.coerce(supplied);
			if (!result.ok) {
				issues.push({ key: definition.key, message: result.reason });
				values[definition.key] = supplied ?? null;
				continue;
			}
			values[definition.key] = result.value;
			if (definition.required && codec.isEmpty(result.value)) {
				issues.push({ key: definition.key, message: `${definition.label} is required` });
			}
		}

		const rule = new LogDateRule(type.dateKey);
		const date = rule.resolve({
			own: rule.ownDate(values),
			inline: parsed.get(LOG_DATE_KEY)?.text,
			noteDate,
		});
		if (date.kind === 'invalid') issues.push({ key: LOG_DATE_KEY, message: date.message });
		return date.kind === 'none' || date.kind === 'invalid'
			? { values, issues }
			: { values, date: date.date, issues };
	}

	private checkKeys(parsed: ParsedLogLine, type: LogType, issues: ValidationError[]): void {
		const seen = new Set<string>();
		for (const field of parsed.fields) {
			if (seen.has(field.key)) issues.push({ key: field.key, message: `Field "${field.key}" appears more than once` });
			seen.add(field.key);
			const known = field.key === LOG_TYPE_KEY || field.key === LOG_DATE_KEY || type.field(field.key) !== undefined;
			if (!known) issues.push({ key: field.key, message: `Unknown field "${field.key}"` });
		}
	}
}
