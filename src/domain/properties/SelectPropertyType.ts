import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

export class SelectPropertyType implements PropertyType {
	readonly id: string = 'select';
	readonly label: string = 'Select';

	validate(value: unknown, definition: PropertyDefinition): string | null {
		if (value === null) return null;
		if (typeof value !== 'string') return 'Expected one of the allowed choices';
		return this.choicesOf(definition).includes(value) ? null : `"${value}" is not an allowed choice`;
	}

	coerce(value: unknown, definition: PropertyDefinition): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (typeof value !== 'string') return { ok: false, reason: 'Cannot convert to a choice' };
		const trimmed = value.trim();
		if (trimmed === '') return { ok: true, value: null };
		const lower = trimmed.toLowerCase();
		const match = this.choicesOf(definition).find((choice) => choice.toLowerCase() === lower);
		return match === undefined
			? { ok: false, reason: `"${trimmed}" is not an allowed choice` }
			: { ok: true, value: match };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const fallback = definition.defaultValue;
		return typeof fallback === 'string' && this.choicesOf(definition).includes(fallback)
			? fallback
			: null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(definition: PropertyDefinition): FieldDescriptor {
		return { kind: 'select', choices: this.choicesOf(definition) };
	}

	private choicesOf(definition: PropertyDefinition): readonly string[] {
		return definition.options.choices ?? [];
	}
}
