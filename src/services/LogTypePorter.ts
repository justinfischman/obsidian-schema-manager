import type { LogType } from '../domain/logs/LogType';
import type { LogTypeRegistry } from './LogTypeRegistry';
import type { LogTypeStore } from './LogTypeStore';

/** What the porter needs from the log type store. */
export type LogTypePorterStore = Pick<LogTypeStore, 'snapshot' | 'parseSnapshot' | 'validateForSave' | 'save' | 'remove'>;
/** What the porter needs from the log type registry. */
export type LogTypePorterRegistry = Pick<LogTypeRegistry, 'list' | 'get' | 'set'>;

/** The log types in an import are not acceptable. `SchemaPorter` reports it as a rejected import. */
export class LogTypeImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'LogTypeImportError';
	}
}

export interface LogTypeImportEntry {
	readonly action: 'add' | 'replace' | 'unchanged';
	readonly type: LogType;
	/** The stored type this entry overwrites. */
	readonly existing?: LogType;
}

export interface LogTypeImportResult {
	readonly added: number;
	readonly replaced: number;
	readonly unchanged: number;
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The log type half of a schema export and import. Validates completely before anything is written. */
export class LogTypePorter {
	constructor(
		private readonly store: LogTypePorterStore,
		private readonly registry: LogTypePorterRegistry,
	) {}

	/** Snapshots of every log type, in registry order; empty when there are none. */
	exportAll(): unknown[] {
		return this.registry.list().map((type) => JSON.parse(this.store.snapshot(type)) as unknown);
	}

	/**
	 * Checks each incoming log type: it parses, ids are unique, and every entity-reference target is in
	 * `entityTypeIds` (stored entity types plus those in the same import). Throws `LogTypeImportError`.
	 */
	async prepare(raw: unknown, entityTypeIds: ReadonlySet<string>): Promise<LogTypeImportEntry[]> {
		if (!Array.isArray(raw)) throw new LogTypeImportError('The logTypes entry must be a list');
		const seen = new Set<string>();
		const entries: LogTypeImportEntry[] = [];
		for (const [index, item] of (raw as unknown[]).entries()) {
			const parsed = this.store.parseSnapshot(JSON.stringify(item));
			if (!parsed.ok) throw new LogTypeImportError(`Log type ${index + 1}: ${parsed.errors.join('; ')}`);
			const type = parsed.type;
			const label = `Log type ${index + 1} (${type.name})`;
			if (seen.has(type.id)) throw new LogTypeImportError(`${label}: the id "${type.id}" appears twice`);
			seen.add(type.id);
			for (const target of type.referencedEntityTypeIds()) {
				if (!entityTypeIds.has(target)) throw new LogTypeImportError(`${label}: entity type "${target}" does not exist`);
			}
			const entry = this.entryFor(type, this.registry.get(type.id));
			try {
				if (entry.action !== 'unchanged') await this.store.validateForSave(type);
			} catch (error) {
				throw new LogTypeImportError(`${label}: ${describe(error)}`);
			}
			entries.push(entry);
		}
		return entries;
	}

	/** Saves every changed entry. If a save fails, the entries already saved are put back and the error is rethrown. */
	async save(entries: readonly LogTypeImportEntry[]): Promise<void> {
		const saved: LogTypeImportEntry[] = [];
		try {
			for (const entry of entries.filter((e) => e.action !== 'unchanged')) {
				await this.store.save(entry.type);
				saved.push(entry);
			}
		} catch (error) {
			await this.rollback(saved);
			throw error;
		}
	}

	/** Best effort: puts back earlier files, newest first. A failure here must not hide the original error. */
	async rollback(saved: readonly LogTypeImportEntry[]): Promise<void> {
		for (const entry of [...saved].reverse()) {
			try {
				if (entry.existing) await this.store.save(entry.existing);
				else await this.store.remove(entry.type.id);
			} catch {
				// Nothing more can be done; the original error is reported by the caller.
			}
		}
	}

	/** Puts the changed entries in the registry and counts them. */
	publish(entries: readonly LogTypeImportEntry[]): LogTypeImportResult {
		const changed = entries.filter((entry) => entry.action !== 'unchanged');
		for (const entry of changed) this.registry.set(entry.type);
		return {
			added: changed.filter((entry) => entry.action === 'add').length,
			replaced: changed.filter((entry) => entry.action === 'replace').length,
			unchanged: entries.length - changed.length,
		};
	}

	private entryFor(type: LogType, existing: LogType | undefined): LogTypeImportEntry {
		if (existing === undefined) return { action: 'add', type };
		if (this.store.snapshot(existing) === this.store.snapshot(type)) return { action: 'unchanged', type, existing };
		return { action: 'replace', type, existing };
	}
}
