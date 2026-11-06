import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

export interface ParsedWikiLink {
	readonly target: string;
	readonly alias?: string;
}

const WIKILINK_PATTERN = /^\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/;

/** Parses "[[target]]" or "[[target|alias]]"; returns null for anything else. */
export function parseWikiLink(value: string): ParsedWikiLink | null {
	const match = WIKILINK_PATTERN.exec(value.trim());
	if (match === null) return null;
	const target = (match[1] ?? '').trim();
	if (target === '') return null;
	const alias = match[2]?.trim();
	return alias === undefined || alias === '' ? { target } : { target, alias };
}

export class EntityReferencePropertyType implements PropertyType {
	readonly id: string = 'entityReference';
	readonly label: string = 'Entity reference';

	validate(value: unknown): string | null {
		if (value === null) return null;
		if (typeof value !== 'string') return 'Expected a wikilink';
		return parseWikiLink(value) === null ? 'Expected a wikilink like [[Name]]' : null;
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (typeof value !== 'string') return { ok: false, reason: 'Cannot convert to a wikilink' };
		const trimmed = value.trim();
		if (trimmed === '') return { ok: true, value: null };
		if (parseWikiLink(trimmed) !== null) return { ok: true, value: trimmed };
		if (/[[\]|]/.test(trimmed)) return { ok: false, reason: `"${trimmed}" is not a valid link or name` };
		return { ok: true, value: `[[${trimmed}]]` };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const fallback = definition.defaultValue;
		return typeof fallback === 'string' && parseWikiLink(fallback) !== null ? fallback : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(definition: PropertyDefinition): FieldDescriptor {
		const target = definition.options.targetEntityTypeId;
		return target === undefined
			? { kind: 'entityReference' }
			: { kind: 'entityReference', targetEntityTypeId: target };
	}
}
