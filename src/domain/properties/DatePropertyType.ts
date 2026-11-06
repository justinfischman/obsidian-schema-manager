import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:Z|[+-]\d{2}:?\d{2})?$/i;

/** True when the text is a real calendar date in YYYY-MM-DD form (string arithmetic only). */
export function isValidIsoDate(text: string): boolean {
	const match = DATE_PATTERN.exec(text);
	if (match === null) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (month < 1 || month > 12 || day < 1) return false;
	const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
	const monthLengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	return day <= (monthLengths[month - 1] ?? 0);
}

export function pad(value: number, width: number): string {
	return String(value).padStart(width, '0');
}

export class DatePropertyType implements PropertyType {
	readonly id: string = 'date';
	readonly label: string = 'Date';

	validate(value: unknown): string | null {
		if (value === null) return null;
		return typeof value === 'string' && isValidIsoDate(value) ? null : 'Expected a date (YYYY-MM-DD)';
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (value instanceof Date) {
			if (Number.isNaN(value.getTime())) return { ok: false, reason: 'Invalid date' };
			// Local calendar components: the date the user sees, no UTC shift.
			const text = `${pad(value.getFullYear(), 4)}-${pad(value.getMonth() + 1, 2)}-${pad(value.getDate(), 2)}`;
			return { ok: true, value: text };
		}
		if (typeof value !== 'string') return { ok: false, reason: 'Cannot convert to date' };
		const trimmed = value.trim();
		if (trimmed === '') return { ok: true, value: null };
		const datePart = DATE_PATTERN.test(trimmed)
			? trimmed
			: (DATE_PREFIX_PATTERN.exec(trimmed)?.[1] ?? null);
		if (datePart === null || !isValidIsoDate(datePart)) {
			return { ok: false, reason: 'Expected a date (YYYY-MM-DD)' };
		}
		return { ok: true, value: datePart };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const candidate = definition.defaultValue;
		return typeof candidate === 'string' && isValidIsoDate(candidate) ? candidate : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'date' };
	}
}
