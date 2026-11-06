import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { DateTimePropertyType } from '../../../src/domain/properties/DateTimePropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'dt', label: 'DT', typeId: 'datetime', required: false, options: {} };

describe('DateTimePropertyType', () => {
	const type = new DateTimePropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('datetime');
		expect(type.fieldDescriptor().kind).toBe('datetime');
	});
	it('validates stored format', () => {
		expect(type.validate(null)).toBeNull();
		expect(type.validate('2024-03-05T10:30')).toBeNull();
		expect(type.validate('2024-03-05T10:30:15')).toBeNull();
		expect(type.validate('2024-03-05')).not.toBeNull();
		expect(type.validate('2024-03-05T24:00')).not.toBeNull();
		expect(type.validate('2024-03-05T10:60')).not.toBeNull();
		expect(type.validate('2024-02-31T10:00')).not.toBeNull();
		expect(type.validate(5)).not.toBeNull();
	});
	it('coerces strings', () => {
		expect(type.coerce('2024-03-05')).toEqual({ ok: true, value: '2024-03-05T00:00' });
		expect(type.coerce(' 2024-03-05T10:30 ')).toEqual({ ok: true, value: '2024-03-05T10:30' });
		expect(type.coerce('2024-03-05 10:30:15')).toEqual({ ok: true, value: '2024-03-05T10:30:15' });
		expect(type.coerce('2024-03-05T10:30:15.5Z')).toEqual({ ok: true, value: '2024-03-05T10:30:15' });
		expect(type.coerce('')).toEqual({ ok: true, value: null });
		expect(type.coerce(null)).toEqual({ ok: true, value: null });
	});
	it('coerces Date objects using local wall-clock time', () => {
		expect(type.coerce(new Date(2024, 2, 5, 9, 7))).toEqual({ ok: true, value: '2024-03-05T09:07' });
		expect(type.coerce(new Date(NaN)).ok).toBe(false);
	});
	it('rejects invalid input', () => {
		for (const bad of ['2024-02-31', '2024-03-05T25:00', '2024-03-05T10:75', 'noon', 12, false]) {
			expect(type.coerce(bad).ok).toBe(false);
		}
	});
	it('defaults', () => {
		expect(type.defaultValue({ ...def, defaultValue: '2024-03-05T10:30' })).toBe('2024-03-05T10:30');
		expect(type.defaultValue({ ...def, defaultValue: '2024-03-05' })).toBeNull();
	});
});
