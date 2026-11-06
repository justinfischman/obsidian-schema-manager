import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { CheckboxPropertyType } from '../../../src/domain/properties/CheckboxPropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'done', label: 'Done', typeId: 'checkbox', required: false, options: {} };

describe('CheckboxPropertyType', () => {
	const type = new CheckboxPropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('checkbox');
		expect(type.fieldDescriptor().kind).toBe('toggle');
	});
	it('coerces truthy and falsy forms', () => {
		for (const v of [true, 1, 'true', ' TRUE ', 'Yes', '1']) expect(type.coerce(v)).toEqual({ ok: true, value: true });
		for (const v of [false, 0, 'false', 'No', '0']) expect(type.coerce(v)).toEqual({ ok: true, value: false });
	});
	it('coerces empties to false and rejects junk', () => {
		expect(type.coerce(null)).toEqual({ ok: true, value: false });
		expect(type.coerce(undefined)).toEqual({ ok: true, value: false });
		expect(type.coerce('')).toEqual({ ok: true, value: false });
		expect(type.coerce('maybe').ok).toBe(false);
		expect(type.coerce(2).ok).toBe(false);
		expect(type.coerce([]).ok).toBe(false);
	});
	it('validates and defaults', () => {
		expect(type.validate(true)).toBeNull();
		expect(type.validate('true')).not.toBeNull();
		expect(type.defaultValue(def)).toBe(false);
		expect(type.defaultValue({ ...def, defaultValue: true })).toBe(true);
	});
});
