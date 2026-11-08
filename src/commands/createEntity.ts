import type { Command, CommandContext } from './CommandContext';
import { EntityCreator } from './EntityCreator';

/** Chooses a type, asks for a name, creates the note, then fills its properties from the edit dialog. */
export class CreateEntityCommand implements Command {
	readonly id = 'create-entity';
	readonly name = 'Create entity';

	constructor(
		private readonly context: CommandContext,
		private readonly creator: EntityCreator = new EntityCreator(context),
	) {}

	async run(): Promise<void> {
		const { schemas, dialogs, notifier, openFile } = this.context;
		const types = schemas.list().map((t) => ({ id: t.id, name: t.name }));
		if (types.length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		// The picker's create row yields a type and a name; an existing selection means nothing to create.
		const result = await dialogs.picker.pick({ types, multiple: false, allowCreate: true, title: 'Create entity' });
		if (result?.kind !== 'create') return;
		const type = schemas.get(result.typeId);
		if (!type) {
			notifier.error(`Unknown entity type: ${result.typeId}`);
			return;
		}
		const created = await this.creator.create(type, result.name);
		if (created?.valuesSaved) await openFile(created.ref.path);
	}
}
