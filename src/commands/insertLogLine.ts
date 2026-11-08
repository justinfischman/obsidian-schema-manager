import { LogDateRule } from '../domain/logs/LogDateRule';
import type { Command, CommandContext } from './CommandContext';

/** Chooses a log type, asks for the line and inserts it at the cursor (or copies it without an editor). */
export class InsertLogLineCommand implements Command {
	readonly id = 'insert-log-line';
	readonly name = 'Insert log line';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { logTypes, dialogs, logLineInserter, notifier, clock, activeFilePath } = this.context;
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
		const path = activeFilePath();
		const noteDate = path === undefined ? undefined : LogDateRule.isoDateFromFileName(path);
		const line = await dialogs.logLine.compose(type, {
			...(noteDate === undefined ? {} : { noteDate }),
			defaultDate: localIsoDate(clock.now()),
		});
		if (line === undefined) return;
		await logLineInserter.insert(line);
	}
}

function localIsoDate(date: Date): string {
	const two = (n: number): string => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
