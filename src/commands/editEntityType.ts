import { EditLock } from './EditLock';
import type { Command, CommandContext } from './CommandContext';
import { EntityTypeEditing } from './EntityTypeEditing';

/** Chooses an entity type and edits its schema, migrating notes first when needed. */
export class EditEntityTypeCommand implements Command {
	readonly id = 'edit-entity-type';
	readonly name = 'Edit entity type';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		await EditLock.for(this.context).run(this.context, () => this.open());
	}

	private async open(): Promise<void> {
		const { schemas, dialogs, notifier } = this.context;
		const items = schemas.list().map((t) => ({ id: t.id, label: t.name }));
		if (items.length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		const chosen = await dialogs.choice.choose(items, 'Choose an entity type to edit');
		const type = chosen === undefined ? undefined : schemas.get(chosen);
		if (type) await new EntityTypeEditing(this.context).edit(type);
	}
}
