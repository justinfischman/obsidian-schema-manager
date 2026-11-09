import type { LogType } from '../domain/logs/LogType';
import type { Notifier } from '../ports/Notifier';
import type { LogTypeRegistry } from '../services/LogTypeRegistry';
import type { LogTypeStore } from '../services/LogTypeStore';
import type { LogTypeEditorDialog } from '../ui/contracts';
import { LogTypeDraft } from '../ui/state/LogTypeDraft';

export interface LogTypeEditingDeps {
	readonly store: Pick<LogTypeStore, 'save' | 'remove'>;
	readonly registry: LogTypeRegistry;
	readonly editor: LogTypeEditorDialog;
	readonly notifier: Notifier;
	readonly confirm: (message: string) => Promise<boolean>;
	/** Supplies ids for new fields; never repeats. */
	readonly newId: () => string;
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Creates, edits and deletes log types. A type is written to its file first and put in the registry
 * only when that worked. There is no migration: lines already written are never touched.
 */
export class LogTypeEditing {
	constructor(private readonly deps: LogTypeEditingDeps) {}

	async create(): Promise<void> {
		const taken = this.deps.registry.list().map((type) => type.id);
		await this.run(new LogTypeDraft(undefined, this.deps.newId, taken), undefined);
	}

	async edit(id: string): Promise<void> {
		const existing = this.deps.registry.get(id);
		if (existing === undefined) return;
		await this.run(new LogTypeDraft(existing, this.deps.newId), existing);
	}

	async remove(id: string): Promise<void> {
		const { registry, store, notifier, confirm } = this.deps;
		const existing = registry.get(id);
		if (existing === undefined) return;
		const message = `Delete the log type ${existing.name}? Lines already written stay in your notes, but they will no longer be recognized. This cannot be undone.`;
		if (!(await confirm(message))) return;
		try {
			await store.remove(id);
			registry.remove(id);
			notifier.info(`Deleted log type ${existing.name}`);
		} catch (error) {
			notifier.error(`Could not delete log type ${existing.name}: ${describe(error)}`);
		}
	}

	private async run(draft: LogTypeDraft, existing: LogType | undefined): Promise<void> {
		const { editor, store, registry, notifier } = this.deps;
		try {
			const edited = await editor.edit(draft);
			if (edited === undefined) return;
			if (existing !== undefined && (edited.id !== existing.id || edited.isTask !== existing.isTask)) {
				notifier.error('The id and the task setting of a log type cannot be changed');
				return;
			}
			await store.save(edited);
			registry.set(edited);
			notifier.info(`Saved log type ${edited.name}`);
		} catch (error) {
			notifier.error(`Could not save the log type: ${describe(error)}`);
		}
	}
}
