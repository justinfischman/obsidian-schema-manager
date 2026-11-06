import type { Command, CommandContext } from './CommandContext';

/** Picks one or more entities and inserts links at the cursor (or copies them without an editor). */
export class InsertEntityLinkCommand implements Command {
	readonly id = 'insert-entity-link';
	readonly name = 'Insert entity link';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, dialogs, createLinkInserter, settings, notifier } = this.context;
		const types = schemas.list().map((t) => ({ id: t.id, name: t.name }));
		if (types.length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		const result = await dialogs.picker.pick({ types, multiple: true, allowCreate: false, title: 'Insert entity link' });
		if (result?.kind !== 'selection' || result.refs.length === 0) return;
		await createLinkInserter().insert(result.refs, settings().linkStyle, 'comma');
	}
}
