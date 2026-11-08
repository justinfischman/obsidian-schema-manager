import { EntityType } from '../domain/EntityType';
import { Schema } from '../domain/Schema';
import {
	LogTypeImportError,
	withUndoFailures,
	type LogTypeImportEntry,
	type LogTypeImportResult,
	type LogTypePorter,
} from './LogTypePorter';
import type { SchemaRegistry } from './SchemaRegistry';
import type { SchemaStore } from './SchemaStore';
import { identityProblem } from './TypeIdentityCheck';

export const EXPORT_FORMAT = 'schema-manager-export';
export const EXPORT_VERSION = 1;

/** What the porter needs from the schema store. */
export type PorterStore = Pick<SchemaStore, 'snapshot' | 'parseSnapshot' | 'validateForSave' | 'save' | 'remove'>;
/** What the porter needs from the registry. */
export type PorterRegistry = Pick<SchemaRegistry, 'list' | 'get' | 'set'>;

/** The import was rejected as a whole; nothing was changed. */
export class SchemaImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'SchemaImportError';
	}
}

export type ImportAction = 'add' | 'replace' | 'unchanged';

export interface ImportEntry {
	readonly action: ImportAction;
	/** The type to store. For `replace`, its schema version is above the one it replaces when the schema differs. */
	readonly type: EntityType;
	/** The stored type this entry overwrites. */
	readonly existing?: EntityType;
}

/** A fully validated import, ready to apply. */
export interface ImportPlan {
	readonly entries: readonly ImportEntry[];
	/** Log types in the file; empty when the file has none. */
	readonly logTypeEntries: readonly LogTypeImportEntry[];
}

export interface ImportResult {
	readonly added: number;
	readonly replaced: number;
	readonly unchanged: number;
	/** Present only when the import contained log types. */
	readonly logTypes?: LogTypeImportResult;
}

interface ParsedDocument {
	readonly incoming: readonly EntityType[];
	/** The `logTypes` value of the file, if it has one. */
	readonly rawLogTypes: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Exports every entity type (and, when log types are supplied, every log type) as one JSON document
 * and imports such a document. `logTypes` is optional in the file; files without it import unchanged.
 * An import is validated completely before anything is written. It never migrates notes.
 */
export class SchemaPorter {
	constructor(
		private readonly store: PorterStore,
		private readonly registry: PorterRegistry,
		private readonly logTypes?: LogTypePorter,
	) {}

	/** One JSON document holding every entity type, in registry order. */
	exportAll(): string {
		const entityTypes = this.registry.list().map((type) => JSON.parse(this.store.snapshot(type)) as unknown);
		const logTypes = this.logTypes?.exportAll() ?? [];
		const document = { format: EXPORT_FORMAT, version: EXPORT_VERSION, entityTypes, ...(logTypes.length > 0 ? { logTypes } : {}) };
		return `${JSON.stringify(document, null, 2)}\n`;
	}

	/**
	 * Validates `text` against the schema file rules and against the stored types.
	 * Throws `SchemaImportError` naming the first problem; nothing is written.
	 */
	async prepare(text: string): Promise<ImportPlan> {
		const { incoming, rawLogTypes } = this.parseDocument(text);
		const entries: ImportEntry[] = [];
		for (const [index, type] of incoming.entries()) {
			const label = `Entity type ${index + 1} (${type.name})`;
			const existing = this.registry.get(type.id);
			const others = [
				...this.registry.list().filter((stored) => stored.id !== type.id),
				...incoming.filter((_, other) => other !== index),
			];
			const problem = identityProblem(type, others);
			if (problem) throw new SchemaImportError(`${label}: ${problem}`);
			const entry = this.entryFor(type, existing);
			try {
				if (entry.action !== 'unchanged') await this.store.validateForSave(entry.type);
			} catch (error) {
				throw new SchemaImportError(`${label}: ${describe(error)}`);
			}
			entries.push(entry);
		}
		return { entries, logTypeEntries: await this.prepareLogTypes(rawLogTypes, incoming) };
	}

	private async prepareLogTypes(raw: unknown, incoming: readonly EntityType[]): Promise<LogTypeImportEntry[]> {
		if (raw === undefined) return [];
		if (this.logTypes === undefined) throw new SchemaImportError('This plugin cannot import log types here');
		const entityTypeIds = new Set([...this.registry.list().map((t) => t.id), ...incoming.map((t) => t.id)]);
		try {
			return await this.logTypes.prepare(raw, entityTypeIds);
		} catch (error) {
			if (error instanceof LogTypeImportError) throw new SchemaImportError(error.message);
			throw error;
		}
	}

	/**
	 * Saves every changed entry, then publishes them to the registry so `schema-changed` fires.
	 * If a save fails, every entry tried, including the failing one, is put back and the error is rethrown.
	 */
	async apply(plan: ImportPlan): Promise<ImportResult> {
		const changed = plan.entries.filter((entry) => entry.action !== 'unchanged');
		const tried: ImportEntry[] = [];
		try {
			for (const entry of changed) {
				tried.push(entry);
				await this.store.save(entry.type);
			}
			await this.logTypes?.save(plan.logTypeEntries);
		} catch (error) {
			throw withUndoFailures(error, await this.rollback(tried));
		}
		for (const entry of changed) this.registry.set(entry.type);
		const logTypes = this.logTypes?.publish(plan.logTypeEntries);
		return {
			added: changed.filter((entry) => entry.action === 'add').length,
			replaced: changed.filter((entry) => entry.action === 'replace').length,
			unchanged: plan.entries.length - changed.length,
			...(plan.logTypeEntries.length > 0 && logTypes !== undefined ? { logTypes } : {}),
		};
	}

	private parseDocument(text: string): ParsedDocument {
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			throw new SchemaImportError('The text is not valid JSON');
		}
		if (!isRecord(json) || json['format'] !== EXPORT_FORMAT) {
			throw new SchemaImportError('This is not a Schema Manager export');
		}
		const version = json['version'];
		if (version !== EXPORT_VERSION) {
			throw new SchemaImportError(
				typeof version === 'number' && version > EXPORT_VERSION
					? `Export version ${version} is newer than this plugin supports (${EXPORT_VERSION})`
					: 'The export has a missing or unknown version',
			);
		}
		const raw = json['entityTypes'];
		if (!Array.isArray(raw)) throw new SchemaImportError('The export has no entityTypes list');
		const rawLogTypes = json['logTypes'];
		if (raw.length === 0 && rawLogTypes === undefined) throw new SchemaImportError('The export contains no entity types');
		const incoming = (raw as unknown[]).map((item, index) => {
			try {
				return this.store.parseSnapshot(JSON.stringify(item));
			} catch (error) {
				throw new SchemaImportError(`Entity type ${index + 1}: ${describe(error)}`);
			}
		});
		return { incoming, rawLogTypes };
	}

	private entryFor(type: EntityType, existing: EntityType | undefined): ImportEntry {
		if (existing === undefined) return { action: 'add', type };
		if (this.store.snapshot(existing) === this.store.snapshot(type)) return { action: 'unchanged', type, existing };
		if (existing.schema.diff(type.schema).isEmpty()) return { action: 'replace', type, existing };
		const version = Math.max(type.schema.version, existing.schema.version + 1);
		return { action: 'replace', type: withVersion(type, version), existing };
	}

	/** Best effort: puts back earlier files, newest first. Returns the ids that could not be put back. */
	private async rollback(tried: readonly ImportEntry[]): Promise<string[]> {
		const stuck: string[] = [];
		for (const entry of [...tried].reverse()) {
			try {
				if (entry.existing) await this.store.save(entry.existing);
				else await this.store.remove(entry.type.id);
			} catch {
				stuck.push(entry.type.id);
			}
		}
		return stuck;
	}
}

function withVersion(type: EntityType, version: number): EntityType {
	return new EntityType({
		id: type.id,
		name: type.name,
		icon: type.icon,
		folder: type.folder,
		templatePath: type.templatePath,
		basePath: type.basePath,
		schema: new Schema(version, type.schema.properties),
	});
}
