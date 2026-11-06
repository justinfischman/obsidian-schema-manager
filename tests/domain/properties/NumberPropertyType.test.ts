import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { NumberPropertyType } from '../../../src/domain/properties/NumberPropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'n', label: 'N', typeId: 'number', required: false, options: {} };

describe('NumberPropertyType', () => {
	const type = new NumberPropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('number');
		expect(type.fieldDescriptor().kind).toBe('number');
	});
	it('validates', () => {
		expect(type.validate(null)).toBeNull();
		expect(type.validate(0)).toBeNull();
		expect(type.validate(-1.5)).toBeNull();
		expect(type.validate(NaN)).not.toBeNull();
		expect(type.validate(Infinity)).not.toBeNull();
		expect(type.validate('5')).not.toBeNull();
	});
	it('coerces numeric strings', () => {
		expect(type.coerce('  42 ')).toEqual({ ok: true, value: 42 });
		expect(type.coerce('-1.5e2')).toEqual({ ok: true, value: -150 });
		expect(type.coerce('.5')).toEqual({ ok: true, value: 0.5 });
		expect(type.coerce('')).toEqual({ ok: true, value: null });
		expect(type.coerce('  ')).toEqual({ ok: true, value: null });
		expect(type.coerce(undefined)).toEqual({ ok: true, value: null });
		expect(type.coerce(7)).toEqual({ ok: true, value: 7 });
	});
	it('rejects non-numeric input', () => {
		for (const bad of ['abc', 'NaN', 'Infinity', '0x10', '1,5', '1e999', NaN, Infinity, true, {}]) {
			expect(type.coerce(bad).ok).toBe(false);
		}
	});
	it('defaults', () => {
		expect(type.defaultValue({ ...def, defaultValue: 3 })).toBe(3);
		expect(type.defaultValue({ ...def, defaultValue: 'x' })).toBeNull();
		expect(type.toBaseColumn(def)).toEqual({ key: 'n', displayName: 'N' });
	});
});
