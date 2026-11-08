import type { Command, CommandContext } from './CommandContext';
import type { EntityCreator } from './EntityCreator';

/** Prefix of the stable command id for one type, for example `create-entity-book`. */
export const TYPED_COMMAND_PREFIX = 'create-entity-';

/** "Create <Type name>": asks only for the name, then creates the note and opens it. */
export class CreateTypedEntityCommand implements Command {
	readonly id: string;
	readonly name: string;

	constructor(
		private readonly typeId: string,
		typeName: string,
		private readonly context: CommandContext,
		private readonly creator: EntityCreator,
	) {
		this.id = `${TYPED_COMMAND_PREFIX}${typeId}`;
		this.name = `Create ${typeName}`;
	}

	async run(): Promise<void> {
		const { schemas, dialogs, notifier, openFile } = this.context;
		const type = schemas.get(this.typeId);
		if (!type) {
			notifier.error(`Unknown entity type: ${this.typeId}`);
			return;
		}
		const name = await dialogs.prompt.prompt(`Create ${type.name}`, { placeholder: 'Name' });
		if (name === undefined || name.trim() === '') return;
		const created = await this.creator.create(type, name);
		if (created?.valuesSaved) await openFile(created.ref.path);
	}
}
