import { AlreadyUndoneError } from '../services/migration/UndoLog';
import type { Command, CommandContext } from './CommandContext';

const MAX_REPORTED = 5;

/** Reverts the most recent migration that has not been undone, after confirmation. */
export class UndoLastMigrationCommand implements Command {
	readonly id = 'undo-last-migration';
	readonly name = 'Undo last migration';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { undoLog, migrationRunner, notifier, confirm, schemaStore, schemas } = this.context;
		try {
			const latest = (await undoLog.list()).filter((r) => r.undoneAt === undefined).pop();
			if (!latest) {
				notifier.info('No migration to undo');
				return;
			}
			const notes = latest.entries.length;
			const ok = await confirm(
				`Undo the ${latest.typeId} migration from ${latest.createdAt}? This restores ${notes} note${notes === 1 ? '' : 's'}${latest.schemaBefore === undefined ? '' : ' and the schema as it was before'}.`,
			);
			if (!ok) return;
			const failures = await migrationRunner.undoRecord(latest);
			if (failures.length === 0) {
				if (latest.schemaBefore !== undefined) schemas.set(await schemaStore.restore(latest.schemaBefore));
				notifier.info(`Undid the migration of ${notes} note${notes === 1 ? '' : 's'}${latest.schemaBefore === undefined ? '' : ' and restored the schema'}`);
				return;
			}
			const shown = failures.slice(0, MAX_REPORTED).map((f) => `${f.path}: ${f.message}`);
			const more = failures.length > shown.length ? ` (and ${failures.length - shown.length} more)` : '';
			notifier.error(
				`Undo restored ${notes - failures.length} of ${notes} notes. Failed: ${shown.join('; ')}${more}. Run undo again to retry.`,
			);
		} catch (error) {
			notifier.error(
				error instanceof AlreadyUndoneError
					? 'That migration was already undone'
					: `Could not undo: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
}
