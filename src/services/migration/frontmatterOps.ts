import type { FrontmatterValue } from '../../domain/PropertyDefinition';
import type { Frontmatter } from '../../ports/FrontmatterEditor';
import type { NoteChange, UndoEntry } from './types';

/** Defines an own, enumerable property; unlike assignment this is safe for names such as `__proto__`. */
export function setKey(fm: Frontmatter, key: string, value: FrontmatterValue): void {
	Object.defineProperty(fm, key, { value, enumerable: true, writable: true, configurable: true });
}

/** A shallow copy with the same key order, safe for any own key name. */
export function cloneFrontmatter(fm: Frontmatter): Frontmatter {
	const copy: Frontmatter = {};
	for (const [key, value] of Object.entries(fm)) setKey(copy, key, value);
	return copy;
}

/** The one place a planned change is applied; the planner runs it on a copy, the runner on the note. */
export function applyChange(fm: Frontmatter, change: NoteChange): void {
	switch (change.kind) {
		case 'rename':
			renameKey(fm, change.fromKey, change.toKey);
			return;
		case 'add':
			if (!Object.hasOwn(fm, change.key)) setKey(fm, change.key, change.value);
			return;
		case 'remove':
			delete fm[change.key];
			return;
		case 'convert':
			if (Object.hasOwn(fm, change.key)) setKey(fm, change.key, change.value);
			return;
	}
}

/** Renames in place so the key keeps its position among the other properties. */
function renameKey(fm: Frontmatter, fromKey: string, toKey: string): void {
	if (!Object.hasOwn(fm, fromKey) || Object.hasOwn(fm, toKey)) return;
	rebuild(fm, Object.entries(fm).map(([key, value]): [string, FrontmatterValue] => [key === fromKey ? toKey : key, value]));
}

function rebuild(fm: Frontmatter, pairs: readonly (readonly [string, FrontmatterValue])[]): void {
	for (const key of Object.keys(fm)) delete fm[key];
	for (const [key, value] of pairs) setKey(fm, key, value);
}

/** Puts a note back to its recorded key states, then to its recorded key order. */
export function restoreEntry(fm: Frontmatter, entry: UndoEntry): void {
	for (const state of entry.before) {
		if (state.present && state.value !== undefined) setKey(fm, state.key, state.value);
		else delete fm[state.key];
	}
	if (entry.order === undefined) return;
	const known = new Set(entry.order);
	const ordered = entry.order.filter((key) => Object.hasOwn(fm, key));
	const extra = Object.keys(fm).filter((key) => !known.has(key));
	rebuild(fm, [...ordered, ...extra].map((key): [string, FrontmatterValue] => [key, fm[key] as FrontmatterValue]));
}
