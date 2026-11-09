import { LogLineParser, type ParsedLogLine } from '../domain/logs/LogLineParser';
import { LOG_TYPE_KEY } from '../domain/logs/LogType';

/** A line of a note that carries a `logType::` field, parsed. */
export interface ScannedLogLine {
	/** 1-based line number in the note text. */
	readonly lineNumber: number;
	readonly text: string;
	readonly parsed: ParsedLogLine;
}

const MARKER = `${LOG_TYPE_KEY}::`;
const FENCE = /^\s*(`{3,}|~{3,})/;

/** Pure scan of note text: finds log lines, skipping YAML frontmatter and fenced code blocks. */
export class LogLineScanner {
	constructor(private readonly parser: LogLineParser = new LogLineParser()) {}

	/** True when the text could hold a log line; a cheap check before a full scan. */
	static mayContainLogLines(text: string): boolean {
		return text.includes(MARKER);
	}

	scan(text: string): ScannedLogLine[] {
		const lines = text.split(/\r?\n/);
		const found: ScannedLogLine[] = [];
		let i = frontmatterEnd(lines);
		let fence: string | undefined;
		for (; i < lines.length; i++) {
			const line = lines[i] ?? '';
			const opening = FENCE.exec(line)?.[1];
			if (opening !== undefined) {
				if (fence === undefined) fence = opening;
				else if (opening.startsWith(fence.charAt(0)) && opening.length >= fence.length) fence = undefined;
				continue;
			}
			if (fence !== undefined || !line.includes(MARKER)) continue;
			const parsed = this.parser.parse(line);
			if (parsed.get(LOG_TYPE_KEY) === undefined) continue;
			found.push({ lineNumber: i + 1, text: line, parsed });
		}
		return found;
	}
}

/** Index of the first line after a leading `---` block, or 0 when the note has none. */
function frontmatterEnd(lines: readonly string[]): number {
	if ((lines[0] ?? '').trimEnd() !== '---') return 0;
	for (let i = 1; i < lines.length; i++) {
		const line = (lines[i] ?? '').trimEnd();
		if (line === '---' || line === '...') return i + 1;
	}
	return 0;
}
