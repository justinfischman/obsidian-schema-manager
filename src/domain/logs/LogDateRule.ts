import type { FrontmatterValue } from '../PropertyDefinition';
import { isValidIsoDate } from '../properties/DatePropertyType';

/** Where a line's date can come from, in the order they are tried. */
export interface DateSources {
	/** Value of the type's own date field. */
	readonly own?: string | null;
	/** An explicit `[date:: ...]` already on the line. */
	readonly inline?: string | null;
	/** Date of the note, from a `YYYY-MM-DD.md` file name. */
	readonly noteDate?: string | null;
	/** Date to write as `[date:: ...]` when nothing else supplies one. */
	readonly fallback?: string | null;
}

export type DateResolution =
	| { readonly kind: 'own' | 'inline' | 'note' | 'fallback'; readonly date: string }
	| { readonly kind: 'none' }
	| { readonly kind: 'invalid'; readonly message: string };

const DAILY_NOTE_NAME = /^(\d{4}-\d{2}-\d{2})\.md$/;

/**
 * Decides which date a log line has. The type's own date field wins, then an explicit
 * `[date:: ...]` on the line, then the daily-note date, then the fallback, which the
 * formatter writes as `[date:: ...]`. Only `kind: 'fallback'` needs an inline field.
 */
export class LogDateRule {
	constructor(readonly dateKey?: string) {
		Object.freeze(this);
	}

	/** The date part of the own date field's value, or null when absent. */
	ownDate(values: Readonly<Record<string, FrontmatterValue>>): string | null {
		if (this.dateKey === undefined) return null;
		const value = values[this.dateKey];
		return typeof value === 'string' && value !== '' ? value.slice(0, 10) : null;
	}

	resolve(sources: DateSources): DateResolution {
		const ordered: readonly (readonly ['own' | 'inline' | 'note' | 'fallback', string | null | undefined])[] = [
			['own', sources.own],
			['inline', sources.inline],
			['note', sources.noteDate],
			['fallback', sources.fallback],
		];
		for (const [kind, candidate] of ordered) {
			const date = candidate?.trim() ?? '';
			if (date === '') continue;
			if (!isValidIsoDate(date)) return { kind: 'invalid', message: `"${date}" is not a date (YYYY-MM-DD)` };
			return { kind, date };
		}
		return { kind: 'none' };
	}

	/** The ISO date named by a daily note path (`Daily/2024-05-01.md`), else undefined. */
	static isoDateFromFileName(path: string): string | undefined {
		const name = path.replace(/\\/g, '/').split('/').pop() ?? '';
		const match = DAILY_NOTE_NAME.exec(name);
		const date = match?.[1];
		return date !== undefined && isValidIsoDate(date) ? date : undefined;
	}
}
