import type { Command, CommandContext } from './CommandContext';

/** Brings the managed block of every entity type's template up to date. */
export class SyncTemplatesCommand implements Command {
	readonly id = 'sync-templates';
	readonly name = 'Sync templates for all entity types';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, templateSync, notifier } = this.context;
		const counts: Record<string, number> = { created: 0, updated: 0, unchanged: 0 };
		const problems: string[] = [];
		let skipped = 0;
		for (const type of schemas.list()) {
			if (type.templatePath === undefined) {
				skipped++;
				continue;
			}
			try {
				const result = await templateSync.sync(type);
				if (result.status === 'damaged' || result.status === 'refused') {
					problems.push(`${type.name}: ${result.problem ?? result.status}`);
				} else {
					counts[result.status] = (counts[result.status] ?? 0) + 1;
				}
			} catch (error) {
				problems.push(`${type.name}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		notifier.info(
			`Templates: ${counts['created']} created, ${counts['updated']} updated, ${counts['unchanged']} unchanged` +
				(skipped > 0 ? `, ${skipped} without a template path` : ''),
		);
		for (const problem of problems) notifier.error(`Template not updated. ${problem}`);
	}
}
