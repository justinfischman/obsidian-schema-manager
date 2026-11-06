import type { EntityRef } from '../../domain/EntityRef';

export interface ReferenceOption {
	readonly value: string;
	readonly label: string;
}

/** Dropdown options for an entity reference: the entities as wikilinks, plus the current value when it is not among them. */
export function buildReferenceOptions(refs: readonly EntityRef[], current: string | null): readonly ReferenceOption[] {
	const options = refs.map((ref) => ({ value: ref.toWikiLink(), label: ref.name }));
	if (current !== null && current !== '' && !options.some((o) => o.value === current)) {
		options.push({ value: current, label: current });
	}
	return options;
}
