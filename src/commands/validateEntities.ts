import type { Command, CommandContext } from './CommandContext';

const MAX_REPORTED = 5;

/** Checks every entity against its schema. Read-only: nothing is written. */
export class ValidateEntitiesCommand implements Command {
	readonly id = 'validate-entities';
	readonly name = 'Validate all entities against their schemas';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { schemas, repository, frontmatter, propertyTypes, notifier } = this.context;
		let checked = 0;
		let invalid = 0;
		const problems: string[] = [];
		for (const type of schemas.list()) {
			let refs;
			try {
				refs = await repository.list(type.id);
			} catch (error) {
				problems.push(`${type.name}: ${error instanceof Error ? error.message : String(error)}`);
				continue;
			}
			for (const ref of refs) {
				checked++;
				try {
					const { errors } = type.schema.validate(await frontmatter.read(ref.path), propertyTypes);
					if (errors.length === 0) continue;
					invalid++;
					for (const e of errors) problems.push(`${ref.path}: ${e.key}: ${e.message}`);
				} catch (error) {
					invalid++;
					problems.push(`${ref.path}: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
		}
		if (problems.length === 0) {
			notifier.info(`Checked ${checked} entities: no problems`);
			return;
		}
		const shown = problems.slice(0, MAX_REPORTED);
		const more = problems.length > shown.length ? ` (and ${problems.length - shown.length} more)` : '';
		notifier.error(`Checked ${checked} entities: ${invalid} with problems. ${shown.join('; ')}${more}`);
	}
}
