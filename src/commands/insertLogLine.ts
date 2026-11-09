import type { Command, CommandContext } from './CommandContext';
import { LogLineComposer } from './LogLineComposer';

/** Chooses a log type, asks for the line and inserts it at the cursor (or copies it without an editor). */
export class InsertLogLineCommand implements Command {
	readonly id = 'insert-log-line';
	readonly name = 'Insert log line';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { logTypes, dialogs, logLineInserter, notifier } = this.context;
		const types = logTypes.list();
		if (types.length === 0) {
			notifier.info('No log types defined');
			return;
		}
		const chosen = await dialogs.choice.choose(
			types.map((t) => ({ id: t.id, label: t.name })),
			'Choose a log type',
		);
		const type = chosen === undefined ? undefined : logTypes.get(chosen);
		if (type === undefined) return;
		const line = await new LogLineComposer(this.context).compose(type);
		if (line === undefined) return;
		await logLineInserter.insert(line);
	}
}
