import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { PropertyTypeRegistry, UnknownPropertyTypeError } from '../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../src/domain/properties/TextPropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'title', label: 'Title', typeId: 'text', required: false, options: {} };

describe('TextPropertyType', () => {
	const text = new TextPropertyType();
	it('coerces scalars and empties', () => {
		expect(text.coerce(5)).toEqual({ ok: true, value: '5' });
		expect(text.coerce(false)).toEqual({ ok: true, value: 'false' });
		expect(text.coerce('')).toEqual({ ok: true, value: null });
		expect(text.coerce(undefined)).toEqual({ ok: true, value: null });
		expect(text.coerce(['a']).ok).toBe(false);
	});
	it('validates and defaults', () => {
		expect(text.validate('a')).toBeNull();
		expect(text.validate(3)).not.toBeNull();
		expect(text.defaultValue({ ...def, defaultValue: 'x' })).toBe('x');
		expect(text.defaultValue(def)).toBeNull();
	});
});

describe('PropertyTypeRegistry', () => {
	it('registers, looks up, rejects duplicates and unknown ids', () => {
		const registry = new PropertyTypeRegistry();
		registry.register(new TextPropertyType());
		expect(registry.get('text').id).toBe('text');
		expect(() => registry.register(new TextPropertyType())).toThrow();
		expect(() => registry.get('nope')).toThrow(UnknownPropertyTypeError);
	});
});
