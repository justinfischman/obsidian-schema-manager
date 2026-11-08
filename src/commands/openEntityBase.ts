import type { Command, CommandContext } from './CommandContext';

/** Chooses an entity type from a list and opens that type's base file. */
export class OpenEntityBaseCommand implements Command {
	readonly id = 'open-entity-base';
	readonly name = 'Open entity base';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, dialogs, notifier, openFile } = this.context;
		const items = schemas.list().map((t) => ({ id: t.id, label: t.name }));
		if (items.length === 0) {
			notifier.info('No entity types defined');
			return;
		}
		const chosen = await dialogs.choice.choose(items, 'Choose an entity type');
		if (chosen === undefined) return;
		const type = schemas.get(chosen);
		if (!type) {
			notifier.error(`Unknown entity type: ${chosen}`);
			return;
		}
		const basePath = type.effectiveBasePath;
		if (basePath === undefined) {
			notifier.info(`${type.name} has no base path`);
			return;
		}
		try {
			await openFile(basePath);
		} catch (error) {
			notifier.error(`Could not open ${basePath}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
}
