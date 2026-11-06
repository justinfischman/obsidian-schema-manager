import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

function isParsableUrl(text: string): boolean {
	try {
		new URL(text);
		return true;
	} catch {
		return false;
	}
}

export class UrlPropertyType implements PropertyType {
	readonly id: string = 'url';
	readonly label: string = 'URL';

	validate(value: unknown): string | null {
		if (value === null) return null;
		if (typeof value !== 'string') return 'Expected a URL';
		return isParsableUrl(value) ? null : 'Expected a valid URL';
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (typeof value !== 'string') return { ok: false, reason: 'Cannot convert to a URL' };
		const trimmed = value.trim();
		if (trimmed === '') return { ok: true, value: null };
		return isParsableUrl(trimmed)
			? { ok: true, value: trimmed }
			: { ok: false, reason: 'Not a valid URL' };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		return typeof definition.defaultValue === 'string' ? definition.defaultValue : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'url' };
	}
}
