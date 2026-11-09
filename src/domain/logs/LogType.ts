import type { PropertyDefinition } from '../PropertyDefinition';
import type { Schema } from '../Schema';

export interface LogTypeInit {
	readonly id: string;
	readonly name: string;
	/** Task types render a checkbox prefix (`- [ ] `); the checkbox is completion. */
	readonly isTask: boolean;
	/** Append ` #<id>` to every line. */
	readonly addTag: boolean;
	/** Key of a date or datetime field that overrides the note and fallback dates. */
	readonly dateKey?: string;
	/** Label for the free-text description in forms. */
	readonly descriptionLabel?: string;
	readonly schema: Schema;
}

/** Inline-field key that names the log type on every line. */
export const LOG_TYPE_KEY = 'logType';
/** Inline-field key that carries the fallback date. */
export const LOG_DATE_KEY = 'date';

const RESERVED_KEYS: readonly string[] = [LOG_TYPE_KEY.toLowerCase(), LOG_DATE_KEY];
const ID_PATTERN = /^[a-z][a-z0-9_-]*$/;
const KEY_PATTERN = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u;
const DATE_TYPE_IDS: readonly string[] = ['date', 'datetime'];
const ENTITY_REFERENCE_TYPE_ID = 'entityReference';

/** Immutable description of a kind of log line: its fields, whether it is a task and how it is dated. */
export class LogType {
	readonly id: string;
	readonly name: string;
	readonly isTask: boolean;
	readonly addTag: boolean;
	readonly dateKey?: string;
	readonly descriptionLabel: string;
	readonly schema: Schema;

	constructor(init: LogTypeInit) {
		if (!ID_PATTERN.test(init.id)) {
			throw new Error(`Log type id "${init.id}" must be lowercase letters, digits, "-" or "_", starting with a letter`);
		}
		if (init.name.trim() === '') throw new Error('Log type name must not be empty');
		for (const property of init.schema.properties) assertField(property);
		if (init.dateKey !== undefined) assertDateKey(init.dateKey, init.schema);
		this.id = init.id;
		this.name = init.name;
		this.isTask = init.isTask;
		this.addTag = init.addTag;
		this.dateKey = init.dateKey;
		this.descriptionLabel = init.descriptionLabel ?? 'Description';
		this.schema = init.schema;
		Object.freeze(this);
	}

	/** The field with this key, if the schema has one. */
	field(key: string): PropertyDefinition | undefined {
		return this.schema.properties.find((property) => property.key === key);
	}

	/** Ids of the entity types that entity-reference fields point to, without duplicates. */
	referencedEntityTypeIds(): readonly string[] {
		const ids = new Set<string>();
		for (const property of this.schema.properties) {
			const target = property.options.targetEntityTypeId;
			if (property.typeId === ENTITY_REFERENCE_TYPE_ID && target !== undefined) ids.add(target);
		}
		return [...ids];
	}

	/** Line prefix: a task checkbox or a plain bullet. */
	prefix(checked = false): string {
		if (!this.isTask) return '- ';
		return checked ? '- [x] ' : '- [ ] ';
	}

	/** The tag appended to a line, or an empty string when tagging is off. */
	get tag(): string {
		return this.addTag ? `#${this.id}` : '';
	}
}

function assertField(property: PropertyDefinition): void {
	if (!KEY_PATTERN.test(property.key)) {
		throw new Error(`Field key "${property.key}" must be letters, digits, "-" or "_"`);
	}
	if (RESERVED_KEYS.includes(property.key.toLowerCase())) {
		throw new Error(`Field key "${property.key}" is reserved`);
	}
	if (property.typeId === ENTITY_REFERENCE_TYPE_ID) {
		const target = property.options.targetEntityTypeId;
		if (target === undefined || target.trim() === '') {
			throw new Error(`Entity reference field "${property.key}" needs a target entity type`);
		}
	}
}

function assertDateKey(dateKey: string, schema: Schema): void {
	const field = schema.properties.find((property) => property.key === dateKey);
	if (field === undefined) throw new Error(`Date key "${dateKey}" is not a field of the schema`);
	if (!DATE_TYPE_IDS.includes(field.typeId)) {
		throw new Error(`Date key "${dateKey}" must name a date or datetime field`);
	}
}
