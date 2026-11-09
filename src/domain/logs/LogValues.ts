/**
 * Field values of a log line and the escaping rules that keep them inside `[key:: value]`.
 *
 * Escape table (applied to plain values and list items; unescape reverses it; the description is never escaped):
 *   `\`            -> `\\`   backslash is the escape character
 *   `[`            -> `\[`   would open a nested field or link
 *   `]`            -> `\]`   would close the field early
 *   `::`           -> `\::`  every colon that is directly followed by a colon gets a backslash
 *   `,`            -> `\,`   list items only: the comma separates items
 *   CR / LF / CRLF -> one space (each run collapses; text is never rejected for newlines)
 * Unescape turns `\x` into `x` for any character `x`; a lone trailing backslash is kept.
 * `|` needs no escape in plain values. Wikilinks (`[[path|name]]`) are written raw, so their
 * brackets and `|` stay; a link containing a backslash cannot be written and is a validation error.
 * Inside a list, items split on commas that are not escaped and not inside brackets.
 */
import type { FrontmatterValue } from '../PropertyDefinition';

/** The value of one field as supplied by a form or API: a scalar, or a list of items. */
export type LogFieldValue = FrontmatterValue | undefined;

/** Field values by property key. */
export type LogValues = Readonly<Record<string, LogFieldValue>>;

const NEWLINE_RUN = /[\r\n]+/g;
const PLAIN_ESCAPES = /[\\[\]]|:(?=:)/g;
const ITEM_ESCAPES = /[\\[\],]|:(?=:)/g;
const ESCAPED_CHAR = /\\([\s\S])/g;

/** Replaces each run of line breaks with a single space. */
export function collapseNewlines(text: string): string {
	return text.replace(NEWLINE_RUN, ' ');
}

/** Escapes text for a description or a scalar value. */
export function escapeText(text: string): string {
	return text.replace(PLAIN_ESCAPES, (match) => `\\${match}`);
}

/** Escapes text for one item of a list value. */
export function escapeItem(text: string): string {
	return text.replace(ITEM_ESCAPES, (match) => `\\${match}`);
}

/** Reverses `escapeText` and `escapeItem`. */
export function unescapeText(text: string): string {
	return text.replace(ESCAPED_CHAR, '$1');
}

/** Splits the raw text of a list value into unescaped, trimmed, non-empty items. */
export function splitItems(raw: string): string[] {
	const items: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < raw.length; i++) {
		const ch = raw.charAt(i);
		if (ch === '\\') {
			i++;
		} else if (ch === '[') {
			depth++;
		} else if (ch === ']') {
			depth = Math.max(0, depth - 1);
		} else if (ch === ',' && depth === 0) {
			items.push(raw.slice(start, i));
			start = i + 1;
		}
	}
	items.push(raw.slice(start));
	return items.map((item) => unescapeText(item.trim()).trim()).filter((item) => item !== '');
}
