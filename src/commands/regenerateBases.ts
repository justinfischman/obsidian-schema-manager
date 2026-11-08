import type { Command, CommandContext } from './CommandContext';

/** Rewrites the base file of every entity type, never overwriting user edits. */
export class RegenerateBasesCommand implements Command {
	readonly id = 'regenerate-bases';
	readonly name = 'Regenerate bases for all entity types';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, baseGenerator, notifier } = this.context;
		const counts: Record<string, number> = {};
		const problems: string[] = [];
		let skipped = 0;
		for (const type of schemas.list()) {
			if (type.effectiveBasePath === undefined) {
				skipped++;
				continue;
			}
			try {
				const result = await baseGenerator.generate(type);
				counts[result.status] = (counts[result.status] ?? 0) + 1;
				if (result.status === 'sibling-written') {
					problems.push(`${type.name}: has your edits, wrote ${result.path} instead`);
				} else if (result.status === 'sibling-edited') {
					problems.push(`${type.name}: ${result.path} also has edits, nothing written`);
				}
			} catch (error) {
				problems.push(`${type.name}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		const summary = Object.entries(counts).map(([status, n]) => `${n} ${status}`);
		if (skipped > 0) summary.push(`${skipped} without a base path`);
		notifier.info(`Bases: ${summary.length > 0 ? summary.join(', ') : 'nothing to do'}`);
		for (const problem of problems) notifier.error(`Base needs attention. ${problem}`);
	}
}
