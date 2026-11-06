import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { LongTextPropertyType } from '../../../src/domain/properties/LongTextPropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'notes', label: 'Notes', typeId: 'longText', required: false, options: {} };

describe('LongTextPropertyType', () => {
	const type = new LongTextPropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('longText');
		expect(type.fieldDescriptor().kind).toBe('textarea');
	});
	it('coerces', () => {
		expect(type.coerce('a\nb')).toEqual({ ok: true, value: 'a\nb' });
		expect(type.coerce('')).toEqual({ ok: true, value: null });
		expect(type.coerce(3)).toEqual({ ok: true, value: '3' });
		expect(type.coerce({}).ok).toBe(false);
	});
	it('validates and defaults', () => {
		expect(type.validate(null)).toBeNull();
		expect(type.validate(1)).not.toBeNull();
		expect(type.defaultValue({ ...def, defaultValue: 'x' })).toBe('x');
		expect(type.defaultValue(def)).toBeNull();
	});
});
