import type { ReferenceOption } from '../fields/ReferenceOptions';

const MAX_SUGGESTIONS = 8;

/**
 * Chosen values and suggestions of a searchable multi-select over entity references. Options arrive
 * later (they are loaded asynchronously); chosen values that are not among them show as their own text.
 */
export class ReferenceListState {
	private options: readonly ReferenceOption[] = [];
	private readonly picked: string[];

	constructor(
		initial: readonly string[] = [],
		private readonly limit = MAX_SUGGESTIONS,
	) {
		this.picked = [...new Set(initial.filter((value) => value !== ''))];
	}

	setOptions(options: readonly ReferenceOption[]): void {
		this.options = options;
	}

	/** The raw value of the field: chosen values in the order they were added. */
	values(): string[] {
		return [...this.picked];
	}

	/** Chips to draw, with the entity name when known. */
	chosen(): readonly ReferenceOption[] {
		return this.picked.map((value) => ({ value, label: this.options.find((o) => o.value === value)?.label ?? value }));
	}

	/** Unchosen options whose name matches the typed text, names that start with it first, at most `limit`. */
	suggestions(query: string): readonly ReferenceOption[] {
		const needle = query.trim().toLowerCase();
		const open = this.options.filter((o) => !this.picked.includes(o.value));
		const matches = open.filter((o) => o.label.toLowerCase().includes(needle));
		const prefixed = matches.filter((o) => o.label.toLowerCase().startsWith(needle));
		const rest = matches.filter((o) => !o.label.toLowerCase().startsWith(needle));
		return [...prefixed, ...rest].slice(0, this.limit);
	}

	/** Adds a value; false when it is blank or already chosen. */
	add(value: string): boolean {
		if (value === '' || this.picked.includes(value)) return false;
		this.picked.push(value);
		return true;
	}

	remove(value: string): boolean {
		const index = this.picked.indexOf(value);
		if (index < 0) return false;
		this.picked.splice(index, 1);
		return true;
	}

	/** Removes the last chip, as Backspace does in an empty input; false when there is none. */
	removeLast(): boolean {
		return this.picked.pop() !== undefined;
	}
}
