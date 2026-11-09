import type { Notifier } from '../ports/Notifier';
import type { LogQueryBuilder } from './LogQueryBuilder';
import type { Clipboard } from './LinkInserter';
import type { LogTypeRegistry } from './LogTypeRegistry';

/** Copies the ready Dataview queries of a log type to the clipboard. Writes nothing else. */
export class LogQueryCopier {
	constructor(
		private readonly registry: Pick<LogTypeRegistry, 'get'>,
		private readonly builder: Pick<LogQueryBuilder, 'build'>,
		private readonly clipboard: Clipboard,
		private readonly notifier: Notifier,
	) {}

	async copy(typeId: string): Promise<void> {
		const type = this.registry.get(typeId);
		if (type === undefined) {
			this.notifier.error(`Unknown log type "${typeId}"`);
			return;
		}
		const text = this.builder
			.build(type)
			.map((q) => `${q.label}\n\`\`\`dataview\n${q.query}\n\`\`\``)
			.join('\n\n');
		try {
			await this.clipboard.writeText(text);
			this.notifier.info(`Queries for ${type.name} copied to the clipboard.`);
		} catch {
			this.notifier.error('Could not copy the queries.');
		}
	}
}
