import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { DatePropertyType } from '../../../src/domain/properties/DatePropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'd', label: 'D', typeId: 'date', required: false, options: {} };

describe('DatePropertyType', () => {
	const type = new DatePropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('date');
		expect(type.fieldDescriptor().kind).toBe('date');
	});
	it('validates real dates only', () => {
		expect(type.validate(null)).toBeNull();
		expect(type.validate('2024-02-29')).toBeNull();
		expect(type.validate('2023-02-29')).not.toBeNull();
		expect(type.validate('2024-02-31')).not.toBeNull();
		expect(type.validate('2024-13-01')).not.toBeNull();
		expect(type.validate('2024-2-1')).not.toBeNull();
		expect(type.validate('2024-01-01T10:00')).not.toBeNull();
		expect(type.validate(5)).not.toBeNull();
	});
	it('coerces strings', () => {
		expect(type.coerce(' 2024-03-05 ')).toEqual({ ok: true, value: '2024-03-05' });
		expect(type.coerce('2024-03-05T23:59:59Z')).toEqual({ ok: true, value: '2024-03-05' });
		expect(type.coerce('2024-03-05T23:59:59.123+05:30')).toEqual({ ok: true, value: '2024-03-05' });
		expect(type.coerce('')).toEqual({ ok: true, value: null });
		expect(type.coerce(undefined)).toEqual({ ok: true, value: null });
	});
	it('coerces Date objects using local calendar day', () => {
		expect(type.coerce(new Date(2024, 2, 5, 23, 30))).toEqual({ ok: true, value: '2024-03-05' });
		expect(type.coerce(new Date(NaN)).ok).toBe(false);
	});
	it('rejects invalid input', () => {
		for (const bad of ['2024-02-31', '2024-02-31T10:00', 'tomorrow', '2024-03-05Tjunk', 20240305, true]) {
			expect(type.coerce(bad).ok).toBe(false);
		}
	});
	it('defaults', () => {
		expect(type.defaultValue({ ...def, defaultValue: '2024-01-01' })).toBe('2024-01-01');
		expect(type.defaultValue({ ...def, defaultValue: '2024-02-31' })).toBeNull();
	});
});
