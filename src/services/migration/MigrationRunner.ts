import type { ChangeSuppressor } from '../../ports/ChangeSuppressor';
import type { FrontmatterEditor } from '../../ports/FrontmatterEditor';
import { applyChange } from './frontmatterOps';
import { MigrationInProgressError } from './types';
import type {
	KeyState,
	MigrationFailure,
	MigrationPlan,
	MigrationResult,
	MigrationRunOptions,
	NoteChange,
	PlannedNote,
	UndoEntry,
	UndoRecord,
} from './types';
import type { MigrationBackup } from './MigrationBackup';
import type { UndoLog } from './UndoLog';

/** Applies a migration plan note by note, recording how to undo every edit. */
export class MigrationRunner {
	private running = false;

	constructor(
		private readonly frontmatter: FrontmatterEditor,
		private readonly undo: UndoLog,
		private readonly suppressor: ChangeSuppressor,
		private readonly backup?: MigrationBackup,
	) {}

	async run(plan: MigrationPlan, options: MigrationRunOptions): Promise<MigrationResult> {
		if (this.running) throw new MigrationInProgressError();
		this.running = true;
		try {
			return await this.execute(plan, options);
		} finally {
			this.running = false;
		}
	}

	/** Undoes a record under the same lock as `run`, with change events suppressed. Returns restore failures. */
	async undoRecord(record: UndoRecord): Promise<MigrationFailure[]> {
		if (this.running) throw new MigrationInProgressError();
		this.running = true;
		try {
			return await this.suppressor.suppress(() => this.undo.undo(record, this.frontmatter));
		} finally {
			this.running = false;
		}
	}

	private async execute(plan: MigrationPlan, options: MigrationRunOptions): Promise<MigrationResult> {
		if (!Number.isInteger(options.batchSize) || options.batchSize < 1) {
			throw new Error('batchSize must be a positive integer');
		}
		if (options.backup === true && this.backup === undefined) throw new Error('Backup requested but no backup is configured');
		const resume = options.resume;
		if (resume?.undoneAt !== undefined) throw new Error(`Migration ${resume.id} was already undone`);
		if (resume !== undefined && resume.typeId !== plan.typeId) {
			throw new Error(`Migration ${resume.id} is for type ${resume.typeId}, not ${plan.typeId}`);
		}
		const base = resume ?? this.undo.begin(plan.typeId);
		const schemaBefore = resume?.schemaBefore ?? options.schemaBefore;
		const entries = new Map<string, UndoEntry>((resume?.entries ?? []).map((entry) => [entry.path, entry]));
		const unconfirmed = new Set(resume?.pendingPaths ?? []);
		const finished = new Set([...entries.keys()].filter((path) => !unconfirmed.has(path)));
		// Paths whose edit failed or is unconfirmed: their entry stays because the note may be half edited.
		const pending = new Set<string>(unconfirmed);
		const failed: MigrationFailure[] = [];
		let applied = 0;
		let skipped = 0;
		let done = 0;

		const save = (complete: boolean, pendingPaths: readonly string[]): Promise<void> =>
			this.undo.save({
				formatVersion: base.formatVersion,
				id: base.id,
				typeId: base.typeId,
				createdAt: base.createdAt,
				entries: [...entries.values()],
				...(schemaBefore === undefined ? {} : { schemaBefore }),
				...(pendingPaths.length > 0 ? { pendingPaths } : {}),
				complete,
			});

		for (let start = 0; start < plan.notes.length; start += options.batchSize) {
			const batch = plan.notes.slice(start, start + options.batchSize);
			const todo: PlannedNote[] = [];
			for (const note of batch) {
				if (finished.has(note.path)) {
					skipped++;
					continue;
				}
				try {
					// A pending entry keeps its original before-state: the note may already be edited.
					if (!entries.has(note.path)) entries.set(note.path, await this.capture(note));
					todo.push(note);
				} catch (error) {
					failed.push(failure(note.path, error));
				}
			}
			// A backup failure aborts the batch before undo data is saved or any note is edited.
			if (options.backup === true && this.backup !== undefined) {
				await this.backup.backUp(base.id, todo.map((note) => note.path));
			}
			// Undo data is durable before any edit in this batch; a save failure aborts here.
			await save(false, [...new Set([...pending, ...todo.map((note) => note.path)])]);
			await this.suppressor.suppress(async () => {
				for (const note of todo) {
					try {
						await this.frontmatter.update(note.path, (fm) => {
							for (const change of note.changes) applyChange(fm, change);
						});
						finished.add(note.path);
						pending.delete(note.path);
						applied++;
					} catch (error) {
						failed.push(failure(note.path, error));
						pending.add(note.path);
					}
				}
			});
			done += batch.length;
			await save(false, [...pending]);
			options.onProgress?.({ done, total: plan.notes.length });
		}
		await save(true, [...pending]);
		return { recordId: base.id, applied, skipped, failed };
	}

	/** Reads the touched keys' current state, before any edit. */
	private async capture(note: PlannedNote): Promise<UndoEntry> {
		const current = await this.frontmatter.read(note.path);
		const keys = [...new Set(note.changes.flatMap(touchedKeys))];
		const before = keys.map((key): KeyState => {
			const value = current[key];
			return Object.hasOwn(current, key) && value !== undefined ? { key, present: true, value } : { key, present: false };
		});
		return { path: note.path, before, order: Object.keys(current) };
	}
}

function failure(path: string, error: unknown): MigrationFailure {
	return { path, message: error instanceof Error ? error.message : String(error) };
}

function touchedKeys(change: NoteChange): string[] {
	switch (change.kind) {
		case 'rename':
			return [change.fromKey, change.toKey];
		case 'add':
		case 'remove':
		case 'convert':
			return [change.key];
	}
}
