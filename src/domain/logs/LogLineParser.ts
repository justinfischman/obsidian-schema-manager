import { LOG_TYPE_KEY } from './LogType';
import { splitItems, unescapeText } from './LogValues';

/** One `[key:: value]` found on a line. `raw` is the escaped text between `:: ` and the closing `]`. */
export interface ParsedField {
	readonly key: string;
	readonly raw: string;
	/** `raw` unescaped, as one value. */
	readonly text: string;
	/** `raw` split into list items and unescaped. */
	readonly items: readonly string[];
}

export type LinePrefix = 'task' | 'bullet' | 'none';

/** A log line taken apart. Immutable; knows how to look up its own fields. */
export class ParsedLogLine {
	constructor(
		readonly prefix: LinePrefix,
		/** True for `- [x]`; always false unless the prefix is `task`. */
		readonly checked: boolean,
		readonly description: string,
		readonly fields: readonly ParsedField[],
		/** Hashtags after the first field. Never data. */
		readonly tags: readonly string[],
	) {
		Object.freeze(this);
	}

	/** First field with this key. */
	get(key: string): ParsedField | undefined {
		return this.fields.find((field) => field.key === key);
	}

	/** Value of the `logType` field, if the line has one. */
	get logTypeId(): string | undefined {
		return this.get(LOG_TYPE_KEY)?.text;
	}
}

const TASK_PREFIX = /^\s*-\s+\[([ xX])\](?:\s+|$)/;
const BULLET_PREFIX = /^\s*-\s+/;
const FIELD_START = /\[([\p{L}\p{N}_][\p{L}\p{N}_-]*)::[ \t]?/uy;
const TAG = /^#[\p{L}\p{N}_/-]+$/u;

interface FieldMatch {
	readonly field: ParsedField;
	readonly end: number;
}

/**
 * Tolerant reader: keeps unknown inline fields, needs no known type, copes with nested `[[links]]`.
 * The description is verbatim (never unescaped); escapes apply only inside `[key:: value]`.
 */
export class LogLineParser {
	parse(line: string): ParsedLogLine {
		const { prefix, checked, rest } = splitPrefix(line);
		const fields: ParsedField[] = [];
		const trailing: string[] = [];
		let description = '';
		let textStart = 0;
		let i = 0;
		while (i < rest.length) {
			const ch = rest.charAt(i);
			const match = ch === '[' ? readField(rest, i) : null;
			if (match === null) {
				i++;
				continue;
			}
			const gap = rest.slice(textStart, i);
			if (fields.length === 0) description = gap;
			else trailing.push(gap);
			fields.push(match.field);
			i = match.end;
			textStart = i;
		}
		const tail = rest.slice(textStart);
		if (fields.length === 0) description = tail;
		else trailing.push(tail);
		const tags = trailing.join(' ').split(/\s+/).filter((token) => TAG.test(token));
		return new ParsedLogLine(prefix, checked, description.trim(), fields, tags);
	}
}

function splitPrefix(line: string): { prefix: LinePrefix; checked: boolean; rest: string } {
	const task = TASK_PREFIX.exec(line);
	if (task !== null) {
		return { prefix: 'task', checked: task[1] !== ' ', rest: line.slice(task[0].length) };
	}
	const bullet = BULLET_PREFIX.exec(line);
	if (bullet !== null) return { prefix: 'bullet', checked: false, rest: line.slice(bullet[0].length) };
	return { prefix: 'none', checked: false, rest: line };
}

/** Reads a field starting at `start` (an unescaped `[`), balancing nested brackets; null if not a field. */
function readField(text: string, start: number): FieldMatch | null {
	FIELD_START.lastIndex = start;
	const open = FIELD_START.exec(text);
	const key = open?.[1];
	if (open === null || key === undefined) return null;
	const valueStart = start + open[0].length;
	let depth = 1;
	for (let j = valueStart; j < text.length; j++) {
		const ch = text.charAt(j);
		if (ch === '\\') j++;
		else if (ch === '[') depth++;
		else if (ch === ']' && --depth === 0) {
			const raw = text.slice(valueStart, j);
			const field: ParsedField = { key, raw, text: unescapeText(raw).trim(), items: splitItems(raw) };
			return { field, end: j + 1 };
		}
	}
	return null;
}
