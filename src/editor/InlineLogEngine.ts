import type { LogType } from '../domain/logs/LogType';
import type { Notifier } from '../ports/Notifier';
import type { InlineLogParse, InlineLogParser, InlineLogSuggestion } from '../services/InlineLogParser';
import type { SchemaManagerSettings } from '../settings';
import type { InlineEditorPort } from './InlineSuggestEngine';

/** What the engine needs from the rest of the plugin. */
export interface InlineLogDeps {
	readonly parser: InlineLogParser;
	readonly settings: () => Pick<SchemaManagerSettings, 'inlineTrigger' | 'logTrigger'>;
	/** Looks a log type up by id; the suggestions only carry id and name. */
	readonly getType: (id: string) => LogType | undefined;
	/** Opens the log line form; resolves the finished line, or undefined when cancelled. */
	readonly compose: (type: LogType, description?: string) => Promise<string | undefined>;
	/** Puts the line at the cursor as a line of its own (or copies it without an editor). */
	readonly insert: (line: string) => Promise<void>;
	readonly notifier: Notifier;
}

/** An active log request found before the cursor. */
export interface InlineLogMatch {
	readonly parse: InlineLogParse;
	/** Text from the trigger to the cursor, as typed. */
	readonly typed: string;
}

/**
 * The testable logic behind the inline log popup: finds the request before the cursor, lists the
 * log types and, for the chosen one, opens the form and inserts the line. No Obsidian types.
 */
export class InlineLogEngine {
	constructor(private readonly deps: InlineLogDeps) {}

	/** Finds the request ending at the cursor. Reads the triggers from settings on each call. */
	locate(linePrefix: string): InlineLogMatch | undefined {
		const { logTrigger, inlineTrigger } = this.deps.settings();
		const parse = this.deps.parser.parse(linePrefix, logTrigger, inlineTrigger);
		if (parse === undefined) return undefined;
		return { parse, typed: linePrefix.slice(parse.start, parse.end) };
	}

	/** The log types for the typed text; empty when there are none, so no popup shows. */
	suggest(match: InlineLogMatch): InlineLogSuggestion[] {
		const { logTrigger } = this.deps.settings();
		return this.deps.parser.suggest(match.typed.slice(logTrigger.length));
	}

	/**
	 * Opens the form for the chosen type. Cancelling changes nothing, so the typed text stays. On
	 * submit the typed text is removed (only while the line still holds it) and the line goes in
	 * at that position as a line of its own.
	 */
	async apply(item: InlineLogSuggestion, match: InlineLogMatch, line: number, editor: InlineEditorPort): Promise<void> {
		try {
			const type = this.deps.getType(item.type.id);
			if (type === undefined) return;
			const text = await this.deps.compose(type, item.description);
			if (text === undefined) return;
			const { start, end } = match.parse;
			if (editor.getLine(line).slice(start, end) === match.typed) {
				editor.replaceRange('', { line, ch: start }, { line, ch: end });
				editor.setCursor({ line, ch: start });
			}
			await this.deps.insert(text);
		} catch (error) {
			const detail = error instanceof Error && error.message !== '' ? ` ${error.message}` : '';
			this.deps.notifier.error(`Could not insert the log line.${detail}`);
		}
	}
}
