import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { CommandContext } from './CommandContext';

/** A note that now exists. `valuesSaved` is false when the form values could not be written to it. */
export interface CreatedEntity {
	readonly ref: EntityRef;
	readonly valuesSaved: boolean;
}

/**
 * The one path that makes a note for a new entity: asks for property values when the type has any,
 * lets the repository build the note (folder placeholder, unique name, frontmatter), then fills the
 * values. Used by every create command and by inline creation.
 */
export class EntityCreator {
	constructor(private readonly context: Pick<CommandContext, 'dialogs' | 'repository' | 'frontmatter' | 'notifier'>) {}

	/**
	 * Creates the note, or returns undefined when the user cancelled the property form or creation
	 * failed (the user is told why). If only saving the values failed, the note exists and is returned
	 * with `valuesSaved` false.
	 */
	async create(type: EntityType, name: string): Promise<CreatedEntity | undefined> {
		const { dialogs, repository, frontmatter, notifier } = this.context;
		try {
			const values = type.schema.properties.length > 0 ? await dialogs.edit.edit(type) : {};
			if (values === undefined) return undefined;
			// The repository builds the note from the schema; the template is not rendered here because
			// the repository owns note creation.
			const ref = await repository.create(type.id, name);
			let valuesSaved = true;
			try {
				await frontmatter.update(ref.path, (fm) => {
					for (const [key, value] of Object.entries(values)) fm[key] = value;
				});
			} catch (error) {
				notifier.error(
					`The note ${ref.path} was created but its properties were not saved: ${error instanceof Error ? error.message : String(error)}`,
				);
				valuesSaved = false;
			}
			return { ref, valuesSaved };
		} catch (error) {
			notifier.error(`Could not create ${type.name}: ${error instanceof Error ? error.message : String(error)}`);
			return undefined;
		}
	}
}
