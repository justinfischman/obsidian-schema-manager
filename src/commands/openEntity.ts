import type { Command, CommandContext } from './CommandContext';

/** Picks an entity of any type and opens its note. */
export class OpenEntityCommand implements Command {
	readonly id = 'open-entity';
	readonly name = 'Open entity';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, dialogs, openFile, notifier } = this.context;
		const types = schemas.list().map((t) => ({ id: t.id, name: t.name }));
		if (types.length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		const result = await dialogs.picker.pick({ types, multiple: false, allowCreate: false, title: 'Open entity' });
		const ref = result?.kind === 'selection' ? result.refs[0] : undefined;
		if (ref) await openFile(ref.path);
	}
}
