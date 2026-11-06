import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

const TRUE_WORDS: readonly string[] = ['true', 'yes', '1'];
const FALSE_WORDS: readonly string[] = ['false', 'no', '0', ''];

export class CheckboxPropertyType implements PropertyType {
	readonly id: string = 'checkbox';
	readonly label: string = 'Checkbox';

	validate(value: unknown): string | null {
		return value === null || typeof value === 'boolean' ? null : 'Expected true or false';
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: false };
		if (typeof value === 'boolean') return { ok: true, value };
		if (value === 1) return { ok: true, value: true };
		if (value === 0) return { ok: true, value: false };
		if (typeof value === 'string') {
			const word = value.trim().toLowerCase();
			if (TRUE_WORDS.includes(word)) return { ok: true, value: true };
			if (FALSE_WORDS.includes(word)) return { ok: true, value: false };
		}
		return { ok: false, reason: 'Cannot convert to true or false' };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		return typeof definition.defaultValue === 'boolean' ? definition.defaultValue : false;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'toggle' };
	}
}
