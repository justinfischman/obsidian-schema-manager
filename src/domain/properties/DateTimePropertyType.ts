import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import { isValidIsoDate, pad } from './DatePropertyType';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

const STORED_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const INPUT_PATTERN =
	/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i;
const MESSAGE = 'Expected a date and time (YYYY-MM-DDTHH:mm)';

function isStoredDateTime(text: string): boolean {
	const match = STORED_PATTERN.exec(text);
	if (match === null) return false;
	const seconds = match[4];
	return (
		isValidIsoDate(match[1] ?? '') &&
		Number(match[2]) <= 23 &&
		Number(match[3]) <= 59 &&
		(seconds === undefined || Number(seconds) <= 59)
	);
}

export class DateTimePropertyType implements PropertyType {
	readonly id: string = 'datetime';
	readonly label: string = 'Date and time';

	validate(value: unknown): string | null {
		if (value === null) return null;
		return typeof value === 'string' && isStoredDateTime(value) ? null : MESSAGE;
	}

	coerce(value: unknown): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: null };
		if (value instanceof Date) {
			if (Number.isNaN(value.getTime())) return { ok: false, reason: 'Invalid date' };
			// Local wall-clock components; no UTC shift.
			const date = `${pad(value.getFullYear(), 4)}-${pad(value.getMonth() + 1, 2)}-${pad(value.getDate(), 2)}`;
			return { ok: true, value: `${date}T${pad(value.getHours(), 2)}:${pad(value.getMinutes(), 2)}` };
		}
		if (typeof value !== 'string') return { ok: false, reason: 'Cannot convert to date and time' };
		const trimmed = value.trim();
		if (trimmed === '') return { ok: true, value: null };
		const match = INPUT_PATTERN.exec(trimmed);
		if (match === null) return { ok: false, reason: MESSAGE };
		// Any zone suffix or fraction is dropped without conversion.
		const candidate = `${match[1] ?? ''}T${match[2] ?? '00:00'}`;
		return isStoredDateTime(candidate) ? { ok: true, value: candidate } : { ok: false, reason: MESSAGE };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const candidate = definition.defaultValue;
		return typeof candidate === 'string' && isStoredDateTime(candidate) ? candidate : null;
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(): FieldDescriptor {
		return { kind: 'datetime' };
	}
}
