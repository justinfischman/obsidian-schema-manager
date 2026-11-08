import type { Command, CommandContext } from './CommandContext';

/** Opens the base file of the entity type that owns the active note. */
export class OpenBaseCommand implements Command {
	readonly id = 'open-base';
	readonly name = 'Open base for this note\'s entity type';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, frontmatter, notifier, settings, activeFilePath, openFile } = this.context;
		const path = activeFilePath();
		if (path === undefined) {
			notifier.info('Open a note first');
			return;
		}
		let data: Record<string, unknown>;
		try {
			data = await frontmatter.read(path);
		} catch {
			data = {};
		}
		const type = schemas.list().find((candidate) => candidate.owns(path, data, settings().entityTypeKey));
		if (!type) {
			notifier.info('This note does not belong to an entity type');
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
