import { EntityType } from '../domain/EntityType';
import type { FrontmatterValue, PropertyDefinition, PropertyOptions } from '../domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import { Schema } from '../domain/Schema';
import type { HiddenFileStore } from '../ports/HiddenFileStore';
import type { Notifier } from '../ports/Notifier';
import { assertSafeEntityType } from './safePaths';

export const CURRENT_FORMAT_VERSION = 1;
export const SCHEMA_FOLDER = '.schema-manager/schemas';

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

type UnknownRecord = Record<string, unknown>;

/** Thrown by save/remove when the existing file cannot be safely replaced. */
export class SchemaFileProtectedError extends Error {
	constructor(readonly path: string, reason: string) {
		super(`Refusing to modify ${path}: ${reason}`);
		this.name = 'SchemaFileProtectedError';
	}
}

/** Persists entity types as JSON files, one per type. Files it cannot understand are never modified. */
export class SchemaStore {
	constructor(
		private readonly files: HiddenFileStore,
		private readonly registry: PropertyTypeRegistry,
		private readonly notifier: Notifier,
	) {}

	async loadAll(): Promise<EntityType[]> {
		let paths: string[];
		try {
			paths = await this.files.list(SCHEMA_FOLDER);
		} catch (error) {
			this.notifier.error(`Cannot list schema files in ${SCHEMA_FOLDER}: ${describe(error)}`);
			return [];
		}
		const types: EntityType[] = [];
		for (const path of paths.filter((p) => p.endsWith('.json')).sort()) {
			try {
				types.push(this.parse(await this.files.read(path), path));
			} catch (error) {
				this.notifier.error(`Skipped schema file ${path}: ${describe(error)}`);
			}
		}
		return types;
	}

	/** Dry run of everything `save` checks, without writing. Throws when `save` would. */
	async validateForSave(type: EntityType): Promise<void> {
		await this.prepare(type);
	}

	/** The schema file content for `type`, kept in an undo record. */
	snapshot(type: EntityType): string {
		return serialize(type);
	}

	/** Writes a schema file back from a snapshot and returns the restored type. */
	async restore(snapshot: string): Promise<EntityType> {
		const type = this.parseSnapshot(snapshot);
		await this.save(type);
		return type;
	}

	/** Validates schema file content (the output of `snapshot`) and returns the type. Writes nothing. */
	parseSnapshot(snapshot: string): EntityType {
		let id: unknown;
		try {
			id = (JSON.parse(snapshot) as { id?: unknown }).id;
		} catch {
			throw new Error('the schema is not valid JSON');
		}
		if (typeof id !== 'string' || !SAFE_ID.test(id)) throw new Error('the schema has an invalid id');
		return this.parse(snapshot, this.pathFor(id));
	}

	async save(type: EntityType): Promise<void> {
		const { path, content } = await this.prepare(type);
		await this.files.write(path, content);
	}

	private async prepare(type: EntityType): Promise<{ path: string; content: string }> {
		const path = this.pathFor(type.id);
		this.assertKnownTypes(type);
		assertSafeEntityType(type);
		const content = serialize(type);
		await this.assertReplaceable(path);
		return { path, content };
	}

	async remove(id: string): Promise<void> {
		const path = this.pathFor(id);
		if (!(await this.files.exists(path))) return;
		await this.assertReplaceable(path);
		await this.files.remove(path);
	}

	private pathFor(id: string): string {
		if (!SAFE_ID.test(id)) throw new Error(`Invalid entity type id "${id}"`);
		return `${SCHEMA_FOLDER}/${id}.json`;
	}

	private assertKnownTypes(type: EntityType): void {
		for (const p of type.schema.properties) {
			if (!this.registry.has(p.typeId)) throw new Error(`Unknown property type "${p.typeId}" (${p.key})`);
		}
	}

	/** Passes when the file is absent or parses cleanly; otherwise throws and reports. */
	private async assertReplaceable(path: string): Promise<void> {
		if (!(await this.files.exists(path))) return;
		try {
			this.parse(await this.files.read(path), path);
		} catch (error) {
			const reason = describe(error);
			this.notifier.error(`Not modifying schema file ${path}: ${reason}`);
			throw new SchemaFileProtectedError(path, reason);
		}
	}

	private parse(text: string, path: string): EntityType {
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			throw new Error('invalid JSON');
		}
		if (!isRecord(json)) throw new Error('expected a JSON object');
		const version = json['formatVersion'];
		if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
			throw new Error('missing or invalid formatVersion');
		}
		if (version > CURRENT_FORMAT_VERSION) {
			throw new Error(`formatVersion ${version} is newer than supported ${CURRENT_FORMAT_VERSION}`);
		}
		const type = this.toEntityType(json);
		if (`${SCHEMA_FOLDER}/${type.id}.json` !== path) throw new Error(`id "${type.id}" does not match file name`);
		return type;
	}

	private toEntityType(json: UnknownRecord): EntityType {
		const { id, name, folder, icon, templatePath, basePath, schema } = json;
		if (typeof id !== 'string' || !SAFE_ID.test(id)) throw new Error('invalid id');
		if (typeof name !== 'string') throw new Error('invalid name');
		if (typeof folder !== 'string') throw new Error('invalid folder');
		const optIcon = optionalString(icon, 'icon');
		const optTemplate = optionalString(templatePath, 'templatePath');
		const optBase = optionalString(basePath, 'basePath');
		if (!isRecord(schema)) throw new Error('invalid schema');
		const version = schema['version'];
		const props = schema['properties'];
		if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
			throw new Error('invalid schema.version');
		}
		if (!Array.isArray(props)) throw new Error('invalid schema.properties');
		const definitions = (props as unknown[]).map((p, i) => this.toProperty(p, i));
		const entity = new EntityType({
			id,
			name,
			folder,
			icon: optIcon,
			templatePath: optTemplate,
			basePath: optBase,
			schema: new Schema(version, definitions),
		});
		assertSafeEntityType(entity);
		return entity;
	}

	private toProperty(raw: unknown, index: number): PropertyDefinition {
		const where = `property ${index}`;
		if (!isRecord(raw)) throw new Error(`${where} is not an object`);
		const { id, key, label, typeId, required, defaultValue, options } = raw;
		if (typeof id !== 'string' || id === '') throw new Error(`${where}: invalid id`);
		if (typeof key !== 'string' || key === '') throw new Error(`${where}: invalid key`);
		if (typeof label !== 'string') throw new Error(`${where}: invalid label`);
		if (typeof typeId !== 'string') throw new Error(`${where}: invalid typeId`);
		if (!this.registry.has(typeId)) throw new Error(`${where}: unknown property type "${typeId}"`);
		if (typeof required !== 'boolean') throw new Error(`${where}: invalid required`);
		if (defaultValue !== undefined && !isFrontmatterValue(defaultValue)) {
			throw new Error(`${where}: invalid defaultValue`);
		}
		const base = { id, key, label, typeId, required, options: toOptions(options, where) };
		return defaultValue === undefined ? base : { ...base, defaultValue };
	}
}

function toOptions(raw: unknown, where: string): PropertyOptions {
	if (raw === undefined) return {};
	if (!isRecord(raw)) throw new Error(`${where}: invalid options`);
	const { choices, targetEntityTypeId } = raw;
	const result: { choices?: readonly string[]; targetEntityTypeId?: string } = {};
	if (choices !== undefined) {
		if (!Array.isArray(choices) || !(choices as unknown[]).every((c) => typeof c === 'string')) {
			throw new Error(`${where}: invalid options.choices`);
		}
		result.choices = choices as string[];
	}
	if (targetEntityTypeId !== undefined) {
		if (typeof targetEntityTypeId !== 'string') throw new Error(`${where}: invalid options.targetEntityTypeId`);
		result.targetEntityTypeId = targetEntityTypeId;
	}
	return result;
}

function serialize(type: EntityType): string {
	const document = {
		formatVersion: CURRENT_FORMAT_VERSION,
		id: type.id,
		name: type.name,
		...(type.icon === undefined ? {} : { icon: type.icon }),
		folder: type.folder,
		...(type.templatePath === undefined ? {} : { templatePath: type.templatePath }),
		...(type.basePath === undefined ? {} : { basePath: type.basePath }),
		schema: {
			version: type.schema.version,
			properties: type.schema.properties.map((p) => ({
				id: p.id,
				key: p.key,
				label: p.label,
				typeId: p.typeId,
				required: p.required,
				...(p.defaultValue === undefined ? {} : { defaultValue: p.defaultValue }),
				options: {
					...(p.options.choices === undefined ? {} : { choices: [...p.options.choices] }),
					...(p.options.targetEntityTypeId === undefined
						? {}
						: { targetEntityTypeId: p.options.targetEntityTypeId }),
				},
			})),
		},
	};
	return `${JSON.stringify(document, null, 2)}\n`;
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
	if (typeof value !== 'string') throw new Error(`invalid ${field}`);
	return value;
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
