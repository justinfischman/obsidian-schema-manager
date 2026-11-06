import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

const NUMERIC_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

export class NumberPropertyType implements PropertyType {
	readonly id: string = 'number';
	readonly label: string = 'Number';

	validate(value: unknown): string | null {
		if (value === null) return null;
		return typeof value === 'number' && Number.isFinite(value) ? null : 'Expected a finite number';
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (typeof value === 'number') {
			return Number.isFinite(value)
				? { ok: true, value }
				: { ok: false, reason: 'Number must be finite' };
		}
		if (typeof value === 'string') {
			const trimmed = value.trim();
			if (trimmed === '') return { ok: true, value: null };
			if (!NUMERIC_PATTERN.test(trimmed)) return { ok: false, reason: 'Not a number' };
			const parsed = Number(trimmed);
			return Number.isFinite(parsed)
				? { ok: true, value: parsed }
				: { ok: false, reason: 'Number must be finite' };
		}
		return { ok: false, reason: 'Cannot convert to number' };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const candidate = definition.defaultValue;
		return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'number' };
	}
}
