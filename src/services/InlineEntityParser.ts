import { inlineTriggerProblem } from '../settings';

/** The part of an entity type the parser needs. */
export interface InlineTypeRef {
	readonly id: string;
	readonly name: string;
}

interface ParseBase {
	/** Index in the parsed text where the replaceable range starts: the trigger, or 0 without one. */
	readonly start: number;
	/** Index where the range ends: the end of the parsed text, which is the cursor. */
	readonly end: number;
}

/** Still typing the type: `@@bo` has no colon yet. */
export interface TypeStageParse extends ParseBase {
	readonly stage: 'type';
	/** Text typed after the trigger, trimmed at the end. May be empty. */
	readonly typeQuery: string;
}

/** The type is resolved and the name is being typed: `@@book:Du`. */
export interface NameStageParse extends ParseBase {
	readonly stage: 'name';
	readonly typeId: string;
	/** Text after the colon without leading spaces. May be empty and may contain spaces. */
	readonly name: string;
}

export type InlineParse = TypeStageParse | NameStageParse;

/**
 * Reads `<trigger><type>:<name>` from the text before the cursor.
 *
 * A type matches by id or name ignoring case: an exact match first, then a prefix that only one type
 * has. An unknown or ambiguous type before the colon gives no parse, so nothing is offered.
 */
export class InlineEntityParser {
	constructor(private readonly types: () => readonly InlineTypeRef[]) {}

	/**
	 * Parses the last trigger on the line. The trigger must start the text or follow a character that
	 * is not a letter or digit, so `a@@b` is not a trigger. Returns undefined for no match, an invalid
	 * trigger, a line break, or a closed link (`]]`) after the trigger.
	 */
	parse(text: string, trigger: string): InlineParse | undefined {
		if (inlineTriggerProblem(trigger) !== null) return undefined;
		const start = this.triggerStart(text, trigger);
		if (start === undefined) return undefined;
		return this.parseBody(text.slice(start + trigger.length), start, text.length);
	}

	/** Parses the quick create input, which is `<type>:<name>` without a trigger. */
	parseBare(text: string): InlineParse | undefined {
		return this.parseBody(text, 0, text.length);
	}

	private triggerStart(text: string, trigger: string): number | undefined {
		let index = text.lastIndexOf(trigger);
		while (index >= 0) {
			const before = index === 0 ? '' : (text[index - 1] ?? '');
			if (before === '' || !/[\p{L}\p{N}]/u.test(before)) return index;
			if (index === 0) break;
			index = text.lastIndexOf(trigger, index - 1);
		}
		return undefined;
	}

	private parseBody(body: string, start: number, end: number): InlineParse | undefined {
		if (/[\r\n]/.test(body) || body.includes(']]')) return undefined;
		if (/^\s/.test(body)) return undefined;
		const colon = body.indexOf(':');
		if (colon === -1) return { stage: 'type', start, end, typeQuery: body.trimEnd() };
		const type = this.resolve(body.slice(0, colon).trim());
		if (type === undefined) return undefined;
		return { stage: 'name', start, end, typeId: type.id, name: body.slice(colon + 1).trimStart() };
	}

	private resolve(query: string): InlineTypeRef | undefined {
		const needle = query.toLowerCase();
		if (needle === '') return undefined;
		const types = this.types();
		const exact =
			unique(types.filter((t) => t.id.toLowerCase() === needle)) ??
			unique(types.filter((t) => t.name.toLowerCase() === needle));
		if (exact !== undefined) return exact;
		return unique(types.filter((t) => t.id.toLowerCase().startsWith(needle) || t.name.toLowerCase().startsWith(needle)));
	}
}

function unique<T>(items: readonly T[]): T | undefined {
	return items.length === 1 ? items[0] : undefined;
}
