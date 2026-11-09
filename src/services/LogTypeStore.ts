import type { LogType } from '../domain/logs/LogType';
import { LogTypeJson, type LogTypeParseResult } from '../domain/logs/logTypeJson';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { HiddenFileStore } from '../ports/HiddenFileStore';
import { SchemaFileProtectedError } from './SchemaStore';

export const LOG_TYPE_FOLDER = '.schema-manager/logtypes';

const SAFE_ID = /^[a-z][a-z0-9_-]*$/;

/** A log type file that could not be used, and why. */
export interface LogTypeProblem {
	readonly path: string;
	readonly reason: string;
}

export interface LogTypeLoadResult {
	readonly types: readonly LogType[];
	readonly problems: readonly LogTypeProblem[];
}

/**
 * Persists log types as JSON files, one per type, only inside `LOG_TYPE_FOLDER`.
 * Files it cannot understand are reported by `loadAll` and never modified by `save` or `remove`.
 */
export class LogTypeStore {
	private readonly json: LogTypeJson;

	constructor(
		private readonly files: HiddenFileStore,
		private readonly registry: PropertyTypeRegistry,
	) {
		this.json = new LogTypeJson(registry);
	}

	/** Every readable log type, plus a problem entry for each file that is not. Never throws. */
	async loadAll(): Promise<LogTypeLoadResult> {
		let paths: string[];
		try {
			paths = await this.files.list(LOG_TYPE_FOLDER);
		} catch (error) {
			return { types: [], problems: [{ path: LOG_TYPE_FOLDER, reason: `cannot list files: ${describe(error)}` }] };
		}
		const types: LogType[] = [];
		const problems: LogTypeProblem[] = [];
		for (const path of paths.filter((p) => p.endsWith('.json')).sort()) {
			try {
				const result = this.parseFile(await this.files.read(path), path);
				if (result.ok) types.push(result.type);
				else problems.push({ path, reason: result.errors.join('; ') });
			} catch (error) {
				problems.push({ path, reason: describe(error) });
			}
		}
		return { types, problems };
	}

	/** The file content for `type`; also the form used in exports. */
	snapshot(type: LogType): string {
		return this.json.serialize(type);
	}

	/** Validates file content (the output of `snapshot`) for this store. Writes nothing. */
	parseSnapshot(text: string): LogTypeParseResult {
		return this.json.parseText(text);
	}

	/** Dry run of everything `save` checks, without writing. Throws when `save` would. */
	async validateForSave(type: LogType): Promise<void> {
		await this.prepare(type);
	}

	/** Writes the type's file. Throws `SchemaFileProtectedError` when an unreadable file is in the way. */
	async save(type: LogType): Promise<void> {
		const { path, content } = await this.prepare(type);
		await this.files.write(path, content);
	}

	/** Deletes the type's file; a missing file is fine, an unreadable one is protected. */
	async remove(id: string): Promise<void> {
		const path = this.pathFor(id);
		if (!(await this.files.exists(path))) return;
		await this.assertReplaceable(path);
		await this.files.remove(path);
	}

	private async prepare(type: LogType): Promise<{ path: string; content: string }> {
		const path = this.pathFor(type.id);
		for (const property of type.schema.properties) {
			if (!this.registry.has(property.typeId)) {
				throw new Error(`Unknown property type "${property.typeId}" (${property.key})`);
			}
		}
		const content = this.snapshot(type);
		await this.assertReplaceable(path);
		return { path, content };
	}

	private pathFor(id: string): string {
		if (!SAFE_ID.test(id)) throw new Error(`Invalid log type id "${id}"`);
		return `${LOG_TYPE_FOLDER}/${id}.json`;
	}

	/** Passes when the file is absent or parses cleanly; otherwise throws. */
	private async assertReplaceable(path: string): Promise<void> {
		if (!(await this.files.exists(path))) return;
		let reason: string;
		try {
			const result = this.parseFile(await this.files.read(path), path);
			if (result.ok) return;
			reason = result.errors.join('; ');
		} catch (error) {
			reason = describe(error);
		}
		throw new SchemaFileProtectedError(path, reason);
	}

	private parseFile(text: string, path: string): LogTypeParseResult {
		const result = this.json.parseText(text);
		if (!result.ok) return result;
		if (`${LOG_TYPE_FOLDER}/${result.type.id}.json` !== path) {
			return { ok: false, errors: [`id "${result.type.id}" does not match file name`] };
		}
		return result;
	}
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
