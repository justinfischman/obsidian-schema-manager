import { logTriggerProblem } from '../settings';
import { triggerStart } from './triggerStart';

/** The part of a log type the parser needs. */
export interface InlineLogTypeRef {
	readonly id: string;
	readonly name: string;
}

/** The request before the cursor: where the trigger text starts and ends, and what follows the trigger. */
export interface InlineLogParse {
	/** Index in the parsed text where the trigger starts. */
	readonly start: number;
	/** Index where the typed text ends: the end of the parsed text, which is the cursor. */
	readonly end: number;
	/** Text after the trigger, trimmed at the end. May be empty and may contain spaces. */
	readonly query: string;
}

/** A log type to offer, with the description typed after its name (empty when none). */
export interface InlineLogSuggestion {
	readonly type: InlineLogTypeRef;
	readonly description: string;
}

/**
 * Reads `<trigger><log type> <description>` from the text before the cursor.
 *
 * The same rules as the entity trigger apply: it starts the text or follows a character that is not a
 * letter or digit, and there is no request after a line break or a closed link (`]]`).
 */
export class InlineLogParser {
	constructor(private readonly types: () => readonly InlineLogTypeRef[]) {}

	/** Parses the last trigger on the line; undefined for no match, an unusable trigger, a line break or `]]`. */
	parse(text: string, trigger: string, entityTrigger: string): InlineLogParse | undefined {
		if (logTriggerProblem(trigger, entityTrigger) !== null) return undefined;
		const start = triggerStart(text, trigger);
		if (start === undefined) return undefined;
		const body = text.slice(start + trigger.length);
		if (/[\r\n]/.test(body) || body.includes(']]') || /^\s/.test(body)) return undefined;
		return { start, end: text.length, query: body.trimEnd() };
	}

	/**
	 * The types to offer for the text after the trigger. When it begins with a type's id or name and
	 * a space, that type alone is offered and the rest is the description. Otherwise types whose id or
	 * name starts with the text come first, then those that contain it. Empty text offers every type.
	 */
	suggest(query: string): InlineLogSuggestion[] {
		const types = this.types();
		const named = this.named(types, query);
		if (named !== undefined) return [named];
		const needle = query.trim().toLowerCase();
		const prefixed = types.filter((t) => startsWith(t, needle));
		const contained = types.filter((t) => !startsWith(t, needle) && contains(t, needle));
		return [...prefixed, ...contained].map((type) => ({ type, description: '' }));
	}

	private named(types: readonly InlineLogTypeRef[], query: string): InlineLogSuggestion | undefined {
		const lower = query.toLowerCase();
		let best: { type: InlineLogTypeRef; length: number } | undefined;
		for (const type of types) {
			for (const key of [type.id, type.name]) {
				const length = key.length;
				if (length === 0 || !lower.startsWith(key.toLowerCase()) || !/^\s/.test(query.slice(length))) continue;
				if (best === undefined || length > best.length) best = { type, length };
			}
		}
		return best === undefined ? undefined : { type: best.type, description: query.slice(best.length).trim() };
	}
}

function startsWith(type: InlineLogTypeRef, needle: string): boolean {
	return type.id.toLowerCase().startsWith(needle) || type.name.toLowerCase().startsWith(needle);
}

function contains(type: InlineLogTypeRef, needle: string): boolean {
	return type.id.toLowerCase().includes(needle) || type.name.toLowerCase().includes(needle);
}
