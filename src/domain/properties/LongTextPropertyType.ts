import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

export class LongTextPropertyType implements PropertyType {
	readonly id: string = 'longText';
	readonly label: string = 'Long text';

	validate(value: unknown): string | null {
		return value === null || typeof value === 'string' ? null : 'Expected text';
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (typeof value === 'string') return { ok: true, value: value === '' ? null : value };
		if (typeof value === 'number' || typeof value === 'boolean') {
			return { ok: true, value: String(value) };
		}
		return { ok: false, reason: 'Cannot convert to text' };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		return typeof definition.defaultValue === 'string' ? definition.defaultValue : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'textarea' };
	}
}
