import type { FrontmatterValue, PropertyDefinition, PropertyOptions } from '../PropertyDefinition';
import type { PropertyTypeRegistry } from '../properties/PropertyTypeRegistry';
import { Schema } from '../Schema';
import { LogType } from './LogType';

/** `format` value of a log type file; tells it apart from an entity type file. */
export const LOG_TYPE_FORMAT = 'schema-manager-log-type';
/** `version` of the log type file layout. Mirrors `CURRENT_FORMAT_VERSION` of the entity type files. */
export const LOG_TYPE_FORMAT_VERSION = 1;

export type LogTypeParseResult =
	| { readonly ok: true; readonly type: LogType }
	| { readonly ok: false; readonly errors: readonly string[] };

type UnknownRecord = Record<string, unknown>;

/** Raised inside the parser only; `parseValue` turns it into a result. */
class InvalidLogTypeData extends Error {}

/** Converts a `LogType` to and from its JSON file form. Parsing reports bad data as a result, never by throwing. */
export class LogTypeJson {
	constructor(private readonly registry: PropertyTypeRegistry) {}

	/** The file text for `type`. */
	serialize(type: LogType): string {
		return `${JSON.stringify(this.document(type), null, 2)}\n`;
	}

	/** The JSON object for `type`, for embedding in an export. */
	document(type: LogType): UnknownRecord {
		return {
			format: LOG_TYPE_FORMAT,
			version: LOG_TYPE_FORMAT_VERSION,
			id: type.id,
			name: type.name,
			isTask: type.isTask,
			addTag: type.addTag,
			...(type.dateKey === undefined ? {} : { dateKey: type.dateKey }),
			descriptionLabel: type.descriptionLabel,
			schema: {
				version: type.schema.version,
				properties: type.schema.properties.map(propertyDocument),
			},
		};
	}

	parseText(text: string): LogTypeParseResult {
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			return { ok: false, errors: ['invalid JSON'] };
		}
		return this.parseValue(json);
	}

	parseValue(json: unknown): LogTypeParseResult {
		try {
			return { ok: true, type: this.build(json) };
		} catch (error) {
			return { ok: false, errors: [error instanceof Error ? error.message : String(error)] };
		}
	}

	private build(json: unknown): LogType {
		if (!isRecord(json)) throw new InvalidLogTypeData('expected a JSON object');
		if (json['format'] !== LOG_TYPE_FORMAT) throw new InvalidLogTypeData('not a log type file (format)');
		const version = json['version'];
		if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
			throw new InvalidLogTypeData('missing or invalid version');
		}
		if (version > LOG_TYPE_FORMAT_VERSION) {
			throw new InvalidLogTypeData(`version ${version} is newer than supported ${LOG_TYPE_FORMAT_VERSION}`);
		}
		const { id, name, isTask, addTag, schema } = json;
		if (typeof id !== 'string') throw new InvalidLogTypeData('invalid id');
		if (typeof name !== 'string') throw new InvalidLogTypeData('invalid name');
		if (typeof isTask !== 'boolean') throw new InvalidLogTypeData('invalid isTask');
		if (typeof addTag !== 'boolean') throw new InvalidLogTypeData('invalid addTag');
		const dateKey = optionalString(json['dateKey'], 'dateKey');
		const descriptionLabel = optionalString(json['descriptionLabel'], 'descriptionLabel');
		if (!isRecord(schema)) throw new InvalidLogTypeData('invalid schema');
		const schemaVersion = schema['version'];
		const properties = schema['properties'];
		if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion) || schemaVersion < 0) {
			throw new InvalidLogTypeData('invalid schema.version');
		}
		if (!Array.isArray(properties)) throw new InvalidLogTypeData('invalid schema.properties');
		const definitions = (properties as unknown[]).map((raw, index) => this.property(raw, index));
		// The LogType and Schema constructors reject bad ids, keys, duplicates and date keys by throwing.
		return new LogType({ id, name, isTask, addTag, dateKey, descriptionLabel, schema: new Schema(schemaVersion, definitions) });
	}

	private property(raw: unknown, index: number): PropertyDefinition {
		const where = `property ${index}`;
		if (!isRecord(raw)) throw new InvalidLogTypeData(`${where} is not an object`);
		const { id, key, label, typeId, required, defaultValue, options } = raw;
		if (typeof id !== 'string' || id === '') throw new InvalidLogTypeData(`${where}: invalid id`);
		if (typeof key !== 'string' || key === '') throw new InvalidLogTypeData(`${where}: invalid key`);
		if (typeof label !== 'string') throw new InvalidLogTypeData(`${where}: invalid label`);
		if (typeof typeId !== 'string') throw new InvalidLogTypeData(`${where}: invalid typeId`);
		if (!this.registry.has(typeId)) throw new InvalidLogTypeData(`${where}: unknown property type "${typeId}"`);
		if (typeof required !== 'boolean') throw new InvalidLogTypeData(`${where}: invalid required`);
		if (defaultValue !== undefined && !isFrontmatterValue(defaultValue)) {
			throw new InvalidLogTypeData(`${where}: invalid defaultValue`);
		}
		const base = { id, key, label, typeId, required, options: toOptions(options, where) };
		return defaultValue === undefined ? base : { ...base, defaultValue };
	}
}

function propertyDocument(p: PropertyDefinition): UnknownRecord {
	return {
		id: p.id,
		key: p.key,
		label: p.label,
		typeId: p.typeId,
		required: p.required,
		...(p.defaultValue === undefined ? {} : { defaultValue: p.defaultValue }),
		options: {
			...(p.options.choices === undefined ? {} : { choices: [...p.options.choices] }),
			...(p.options.targetEntityTypeId === undefined ? {} : { targetEntityTypeId: p.options.targetEntityTypeId }),
			...(p.options.multiple === undefined ? {} : { multiple: p.options.multiple }),
		},
	};
}

function toOptions(raw: unknown, where: string): PropertyOptions {
	if (raw === undefined) return {};
	if (!isRecord(raw)) throw new InvalidLogTypeData(`${where}: invalid options`);
	const { choices, targetEntityTypeId, multiple } = raw;
	const result: { choices?: readonly string[]; targetEntityTypeId?: string; multiple?: boolean } = {};
	if (choices !== undefined) {
		if (!Array.isArray(choices) || !(choices as unknown[]).every((c) => typeof c === 'string')) {
			throw new InvalidLogTypeData(`${where}: invalid options.choices`);
		}
		result.choices = choices as string[];
	}
	if (targetEntityTypeId !== undefined) {
		if (typeof targetEntityTypeId !== 'string') throw new InvalidLogTypeData(`${where}: invalid options.targetEntityTypeId`);
		result.targetEntityTypeId = targetEntityTypeId;
	}
	if (multiple !== undefined) {
		if (typeof multiple !== 'boolean') throw new InvalidLogTypeData(`${where}: invalid options.multiple`);
		result.multiple = multiple;
	}
	return result;
}

function isRecord(value: unknown): value is UnknownRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFrontmatterValue(value: unknown): value is FrontmatterValue {
	if (value === null) return true;
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return true;
	return Array.isArray(value) && (value as unknown[]).every(isFrontmatterValue);
}

function optionalString(value: unknown, field: string): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'string') throw new InvalidLogTypeData(`invalid ${field}`);
	return value;
}
