import { LogDateRule } from '../domain/logs/LogDateRule';
import type { LogType } from '../domain/logs/LogType';
import type { CommandContext } from './CommandContext';

/** Asks for one log line with the date rules every entry point shares: the note's date, else today. */
export class LogLineComposer {
	constructor(private readonly context: Pick<CommandContext, 'dialogs' | 'clock' | 'activeFilePath'>) {}

	/** Opens the log line form for the type. Resolves the finished line, or undefined when cancelled. */
	async compose(type: LogType, description?: string): Promise<string | undefined> {
		const { dialogs, clock, activeFilePath } = this.context;
		const path = activeFilePath();
		const noteDate = path === undefined ? undefined : LogDateRule.isoDateFromFileName(path);
		return dialogs.logLine.compose(type, {
			...(noteDate === undefined ? {} : { noteDate }),
			defaultDate: localIsoDate(clock.now()),
			...(description === undefined || description === '' ? {} : { description }),
		});
	}
}

function localIsoDate(date: Date): string {
	const two = (n: number): string => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
