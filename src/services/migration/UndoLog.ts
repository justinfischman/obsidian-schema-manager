import type { FrontmatterValue } from '../../domain/PropertyDefinition';
import { filePathProblem } from '../safePaths';
import { restoreEntry } from './frontmatterOps';
import type { Clock } from '../../ports/Clock';
import type { FrontmatterEditor } from '../../ports/FrontmatterEditor';
import type { HiddenFileStore } from '../../ports/HiddenFileStore';
import { MIGRATION_FOLDER, UNDO_FORMAT_VERSION } from './types';
import type { KeyState, MigrationFailure, UndoEntry, UndoRecord } from './types';

/** Left behind by versions that backed up notes before migrating; removed whenever history is pruned. */
const LEGACY_BACKUP_FOLDER = '.schema-manager/backups';
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/** Thrown when an existing undo file cannot be safely replaced. */
export class UndoFileProtectedError extends Error {
	constructor(readonly path: string, reason: string) {
		super(`Refusing to modify ${path}: ${reason}`);
		this.name = 'UndoFileProtectedError';
	}
}

export class AlreadyUndoneError extends Error {
	constructor(id: string) {
		super(`Migration ${id} was already undone`);
		this.name = 'AlreadyUndoneError';
	}
}

/** Persists migration undo records as JSON files and replays them in reverse. */
export class UndoLog {
	private readonly issued = new Set<string>();

	constructor(
		private readonly files: HiddenFileStore,
		private readonly clock: Clock,
	) {}

	begin(typeId: string): UndoRecord {
		const now = this.clock.now();
		const base = now.toISOString().replace(/[:.]/g, '-');
		let id = base;
		for (let n = 2; this.issued.has(id); n++) id = `${base}-${n}`;
		this.issued.add(id);
		return { formatVersion: UNDO_FORMAT_VERSION, id, typeId, createdAt: now.toISOString(), entries: [], complete: false };
	}

	async save(record: UndoRecord): Promise<void> {
		const path = pathFor(record.id);
		if (await this.files.exists(path)) {
			try {
				const existing = parseRecord(await this.files.read(path), record.id);
				if (existing.undoneAt !== undefined && record.undoneAt === undefined) {
					throw new Error('the record was already undone');
				}
			} catch (error) {
				throw new UndoFileProtectedError(path, describe(error));
			}
		}
		await this.files.write(path, JSON.stringify(record, null, 2));
		if (record.complete) await this.pruneOlderThan(record.id);
	}

	/** Deletes every undo record and any legacy backup folder. */
	async clear(): Promise<void> {
		for (const path of await this.files.list(MIGRATION_FOLDER)) {
			if (path.endsWith('.json')) await this.files.remove(path);
		}
		await this.removeLegacyBackups();
	}

	/** Keeps only the newest record: ids are timestamps, so older ones sort before `keepId`. Best effort. */
	private async pruneOlderThan(keepId: string): Promise<void> {
		try {
			for (const path of await this.files.list(MIGRATION_FOLDER)) {
				const id = path.slice(MIGRATION_FOLDER.length + 1).replace(/\.json$/, '');
				if (!path.endsWith('.json') || !SAFE_ID.test(id) || id >= keepId) continue;
				await this.files.remove(path).catch(() => undefined);
			}
		} catch {
			// Pruning must never fail a migration whose record is already saved.
		}
		await this.removeLegacyBackups();
	}

	private async removeLegacyBackups(): Promise<void> {
		try {
			await this.files.removeFolder(LEGACY_BACKUP_FOLDER);
		} catch {
			// Best effort: a leftover folder is harmless.
		}
	}

	async load(id: string): Promise<UndoRecord> {
		const path = pathFor(id);
		return parseRecord(await this.files.read(path), id);
	}

	/** Valid records, oldest first. Unreadable files are skipped, never touched. */
	async list(): Promise<UndoRecord[]> {
		const records: UndoRecord[] = [];
		for (const path of await this.files.list(MIGRATION_FOLDER)) {
			const id = path.slice(MIGRATION_FOLDER.length + 1).replace(/\.json$/, '');
			if (!path.endsWith('.json') || !SAFE_ID.test(id)) continue;
			try {
				records.push(await this.load(id));
			} catch {
				continue;
			}
		}
		return records.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	}

	/**
	 * Restores every entry's key states and key order, continuing past per-file failures. The record
	 * is marked undone only when every note was restored, so a failed undo can be retried.
	 */
	async undo(record: UndoRecord, frontmatter: FrontmatterEditor): Promise<MigrationFailure[]> {
		if (record.undoneAt !== undefined) throw new AlreadyUndoneError(record.id);
		// The caller's copy may be stale: refuse when the saved file is already undone.
		if ((await this.files.exists(pathFor(record.id))) && (await this.load(record.id)).undoneAt !== undefined) {
			throw new AlreadyUndoneError(record.id);
		}
		const failures: MigrationFailure[] = [];
		for (const entry of [...record.entries].reverse()) {
			try {
				await frontmatter.update(entry.path, (fm) => restoreEntry(fm, entry));
			} catch (error) {
				failures.push({ path: entry.path, message: describe(error) });
			}
		}
		if (failures.length === 0) await this.save({ ...record, undoneAt: this.clock.now().toISOString() });
		return failures;
	}
}

function pathFor(id: string): string {
	if (!SAFE_ID.test(id)) throw new Error(`Invalid migration id "${id}"`);
	return `${MIGRATION_FOLDER}/${id}.json`;
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseRecord(text: string, expectedId: string): UndoRecord {
	let json: unknown;
	try {
		json = JSON.parse(text);
	} catch {
		throw new Error('invalid JSON');
	}
	if (!isRecord(json)) throw new Error('expected a JSON object');
	const { formatVersion, id, typeId, createdAt, entries, complete, undoneAt, pendingPaths, schemaBefore } = json;
	if (typeof formatVersion !== 'number' || !Number.isInteger(formatVersion) || formatVersion < 1) {
		throw new Error('missing or invalid formatVersion');
	}
	if (formatVersion > UNDO_FORMAT_VERSION) {
		throw new Error(`formatVersion ${formatVersion} is newer than supported ${UNDO_FORMAT_VERSION}`);
	}
	if (typeof id !== 'string' || !SAFE_ID.test(id) || id !== expectedId) throw new Error('invalid id');
	if (typeof typeId !== 'string') throw new Error('invalid typeId');
	if (typeof createdAt !== 'string') throw new Error('invalid createdAt');
	if (typeof complete !== 'boolean') throw new Error('invalid complete');
	if (undoneAt !== undefined && typeof undoneAt !== 'string') throw new Error('invalid undoneAt');
	if (schemaBefore !== undefined && typeof schemaBefore !== 'string') throw new Error('invalid schemaBefore');
	if (!Array.isArray(entries)) throw new Error('invalid entries');
	if (pendingPaths !== undefined && !(Array.isArray(pendingPaths) && pendingPaths.every(isSafePath))) {
		throw new Error('invalid pendingPaths');
	}
	const parsed = (entries as unknown[]).map(parseEntry);
	return {
		formatVersion,
		id,
		typeId,
		createdAt,
		entries: parsed,
		complete,
		...(pendingPaths === undefined ? {} : { pendingPaths }),
		...(schemaBefore === undefined ? {} : { schemaBefore }),
		...(undoneAt === undefined ? {} : { undoneAt }),
	};
}

function isSafePath(value: unknown): value is string {
	return typeof value === 'string' && filePathProblem(value) === null;
}

function isFrontmatterValue(value: unknown): value is FrontmatterValue {
	if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
	if (typeof value === 'number') return Number.isFinite(value);
	return Array.isArray(value) && value.every(isFrontmatterValue);
}

function parseEntry(value: unknown, index: number): UndoEntry {
	if (!isRecord(value) || !isSafePath(value['path']) || !Array.isArray(value['before'])) {
		throw new Error(`invalid entry ${index}`);
	}
	const order = value['order'];
	if (order !== undefined && !(Array.isArray(order) && order.every((key) => typeof key === 'string'))) {
		throw new Error(`invalid order in entry ${index}`);
	}
	return {
		path: value['path'],
		before: (value['before'] as unknown[]).map(parseState),
		...(order === undefined ? {} : { order }),
	};
}

function parseState(value: unknown): KeyState {
	if (!isRecord(value) || typeof value['key'] !== 'string' || typeof value['present'] !== 'boolean') {
		throw new Error('invalid key state');
	}
	const { key, present } = value;
	if (!present) return { key, present };
	const stored = value['value'];
	if (!isFrontmatterValue(stored)) throw new Error('invalid key state value');
	return { key, present, value: stored };
}
