import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { SelectPropertyType } from '../../../src/domain/properties/SelectPropertyType';

const def: PropertyDefinition = {
	id: 'p1', key: 'status', label: 'Status', typeId: 'select', required: false,
	options: { choices: ['Open', 'Done'] },
};

describe('SelectPropertyType', () => {
	const select = new SelectPropertyType();
	it('validates membership', () => {
		expect(select.validate('Open', def)).toBeNull();
		expect(select.validate(null, def)).toBeNull();
		expect(select.validate('open', def)).not.toBeNull();
		expect(select.validate(3, def)).not.toBeNull();
		expect(select.validate('Open', { ...def, options: {} })).not.toBeNull();
	});
	it('coerces case-insensitively to canonical choice', () => {
		expect(select.coerce(' dOnE ', def)).toEqual({ ok: true, value: 'Done' });
		expect(select.coerce('nope', def).ok).toBe(false);
		expect(select.coerce(1, def).ok).toBe(false);
	});
	it('maps empties to null', () => {
		expect(select.coerce('', def)).toEqual({ ok: true, value: null });
		expect(select.coerce('  ', def)).toEqual({ ok: true, value: null });
		expect(select.coerce(undefined, def)).toEqual({ ok: true, value: null });
	});
	it('defaults, column and field', () => {
		expect(select.defaultValue({ ...def, defaultValue: 'Done' })).toBe('Done');
		expect(select.defaultValue({ ...def, defaultValue: 'Bad' })).toBeNull();
		expect(select.toBaseColumn(def)).toEqual({ key: 'status', displayName: 'Status' });
		expect(select.fieldDescriptor(def)).toEqual({ kind: 'select', choices: ['Open', 'Done'] });
	});
});
