import type { EntityType } from '../domain/EntityType';
import type { Command, CommandContext } from './CommandContext';

/** Chooses a type, asks for a name, creates the note, then fills its properties from the edit dialog. */
export class CreateEntityCommand implements Command {
	readonly id = 'create-entity';
	readonly name = 'Create entity';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, dialogs, notifier } = this.context;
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
		await this.create(type, result.name);
	}

	private async create(type: EntityType, name: string): Promise<void> {
		const { dialogs, repository, frontmatter, openFile, notifier } = this.context;
		try {
			const values = type.schema.properties.length > 0 ? await dialogs.edit.edit(type) : {};
			if (values === undefined) return;
			// The repository builds the note from the schema; the template is not rendered here because
			// the repository owns note creation.
			const ref = await repository.create(type.id, name);
			try {
				await frontmatter.update(ref.path, (fm) => {
					for (const [key, value] of Object.entries(values)) fm[key] = value;
				});
			} catch (error) {
				notifier.error(
					`The note ${ref.path} was created but its properties were not saved: ${error instanceof Error ? error.message : String(error)}`,
				);
				return;
			}
			await openFile(ref.path);
		} catch (error) {
			notifier.error(`Could not create ${type.name}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
}
