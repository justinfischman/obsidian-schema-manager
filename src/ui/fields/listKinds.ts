import type { FieldKind } from './FieldRenderer';

const KINDS_WITHOUT_LIST_OPTION: ReadonlySet<FieldKind> = new Set<FieldKind>(['multiSelect', 'toggle', 'textarea']);

/** True when "Allow several values" applies: multi-select is already a list, toggle and textarea cannot be one. */
export function supportsMultipleValues(kind: FieldKind): boolean {
	return !KINDS_WITHOUT_LIST_OPTION.has(kind);
}

/** Splits comma-separated input into trimmed, non-empty items. */
export function splitListInput(text: string): string[] {
	return text
		.split(',')
		.map((item) => item.trim())
		.filter((item) => item !== '');
}
