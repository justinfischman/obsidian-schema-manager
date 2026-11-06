import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { MultiSelectPropertyType } from '../../../src/domain/properties/MultiSelectPropertyType';

const def: PropertyDefinition = {
	id: 'p1', key: 'tags', label: 'Tags', typeId: 'multiSelect', required: false,
	options: { choices: ['Red', 'Green', 'Blue'] },
};

describe('MultiSelectPropertyType', () => {
	const multi = new MultiSelectPropertyType();
	it('validates arrays of choices', () => {
		expect(multi.validate([], def)).toBeNull();
		expect(multi.validate(['Red', 'Blue'], def)).toBeNull();
		expect(multi.validate(['red'], def)).not.toBeNull();
		expect(multi.validate([1], def)).not.toBeNull();
		expect(multi.validate('Red', def)).not.toBeNull();
		expect(multi.validate(null, def)).not.toBeNull();
	});
	it('coerces arrays, csv and single strings', () => {
		expect(multi.coerce(['red', 'GREEN'], def)).toEqual({ ok: true, value: ['Red', 'Green'] });
		expect(multi.coerce('red, blue ,RED', def)).toEqual({ ok: true, value: ['Red', 'Blue'] });
		expect(multi.coerce('green', def)).toEqual({ ok: true, value: ['Green'] });
	});
	it('fails on unknown or non-text items', () => {
		expect(multi.coerce('red, pink', def).ok).toBe(false);
		expect(multi.coerce([1], def).ok).toBe(false);
		expect(multi.coerce(5, def).ok).toBe(false);
	});
	it('maps empties to []', () => {
		expect(multi.coerce(null, def)).toEqual({ ok: true, value: [] });
		expect(multi.coerce(undefined, def)).toEqual({ ok: true, value: [] });
		expect(multi.coerce('', def)).toEqual({ ok: true, value: [] });
		expect(multi.coerce(' , ', def)).toEqual({ ok: true, value: [] });
	});
	it('defaults, column and field', () => {
		expect(multi.defaultValue(def)).toEqual([]);
		expect(multi.defaultValue({ ...def, defaultValue: ['Red', 'Bad', 1] })).toEqual(['Red']);
		expect(multi.toBaseColumn(def)).toEqual({ key: 'tags', displayName: 'Tags' });
		expect(multi.fieldDescriptor(def)).toEqual({ kind: 'multiSelect', choices: ['Red', 'Green', 'Blue'] });
	});
});
