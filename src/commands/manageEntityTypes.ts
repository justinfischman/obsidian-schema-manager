import { EditLock } from './EditLock';
import type { Command, CommandContext } from './CommandContext';
import { EntityTypeEditing } from './EntityTypeEditing';

const NEW_ITEM = 'new';
const TYPE_PREFIX = 'type:';

/** Lists entity types for editing, with a row to create a new one. */
export class ManageEntityTypesCommand implements Command {
	readonly id = 'manage-entity-types';
	readonly name = 'Manage entity types';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		await EditLock.for(this.context).run(this.context, () => this.open());
	}

	private async open(): Promise<void> {
		const { schemas, dialogs } = this.context;
		const items = [
			...schemas.list().map((t) => ({ id: `${TYPE_PREFIX}${t.id}`, label: t.name })),
			{ id: NEW_ITEM, label: 'New entity type' },
		];
		const chosen = await dialogs.choice.choose(items, 'Manage entity types');
		if (chosen === undefined) return;
		const editing = new EntityTypeEditing(this.context);
		if (chosen === NEW_ITEM) {
			await editing.create();
			return;
		}
		const type = schemas.get(chosen.slice(TYPE_PREFIX.length));
		if (type) await editing.edit(type);
	}
}
