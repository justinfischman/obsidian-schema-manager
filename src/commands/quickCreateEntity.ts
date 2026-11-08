import type { Command, CommandContext } from './CommandContext';
import type { EntityCreator } from './EntityCreator';

/** One input for `type:name`: pick or open an existing entity, or create a new note and open it. */
export class QuickCreateEntityCommand implements Command {
	readonly id = 'quick-create-entity';
	readonly name = 'Quick create entity';

	constructor(
		private readonly context: CommandContext,
		private readonly creator: EntityCreator,
	) {}

	async run(): Promise<void> {
		const { schemas, dialogs, notifier, openFile } = this.context;
		if (schemas.list().length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		const result = await dialogs.quickCreate.ask();
		if (result === undefined) return;
		if (result.kind === 'open') {
			await openFile(result.ref.path);
			return;
		}
		const type = schemas.get(result.typeId);
		if (!type) {
			notifier.error(`Unknown entity type: ${result.typeId}`);
			return;
		}
		const created = await this.creator.create(type, result.name);
		if (created?.valuesSaved) await openFile(created.ref.path);
	}
}
