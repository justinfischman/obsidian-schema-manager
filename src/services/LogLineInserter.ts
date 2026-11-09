import type { LineInserter } from '../ports/LineInserter';
import type { Notifier } from '../ports/Notifier';
import type { Clipboard } from './LinkInserter';

/** Puts a finished log line at the cursor; without an active editor it copies the line and says so. */
export class LogLineInserter {
	constructor(
		private readonly inserter: LineInserter,
		private readonly clipboard: Clipboard,
		private readonly notifier: Notifier,
	) {}

	async insert(line: string): Promise<void> {
		if (this.inserter.insertLineAtCursor(line)) return;
		try {
			await this.clipboard.writeText(line);
			this.notifier.info('No active editor. Log line copied to the clipboard.');
		} catch {
			this.notifier.error('Could not insert or copy the log line.');
		}
	}
}
