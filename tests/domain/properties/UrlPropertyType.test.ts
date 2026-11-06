import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { UrlPropertyType } from '../../../src/domain/properties/UrlPropertyType';

const def: PropertyDefinition = { id: 'p1', key: 'site', label: 'Site', typeId: 'url', required: false, options: {} };

describe('UrlPropertyType', () => {
	const type = new UrlPropertyType();
	it('describes itself', () => {
		expect(type.id).toBe('url');
		expect(type.fieldDescriptor().kind).toBe('url');
	});
	it('validates schemes and rejects junk', () => {
		expect(type.validate(null)).toBeNull();
		expect(type.validate('https://a.com/x?y=1')).toBeNull();
		expect(type.validate('http://a.com')).toBeNull();
		expect(type.validate('mailto:a@b.com')).toBeNull();
		expect(type.validate('not a url')).not.toBeNull();
		expect(type.validate('')).not.toBeNull();
		expect(type.validate(5)).not.toBeNull();
	});
	it('coerces', () => {
		expect(type.coerce('  https://a.com  ')).toEqual({ ok: true, value: 'https://a.com' });
		expect(type.coerce('   ')).toEqual({ ok: true, value: null });
		expect(type.coerce(undefined)).toEqual({ ok: true, value: null });
		expect(type.coerce('nope').ok).toBe(false);
		expect(type.coerce(5).ok).toBe(false);
	});
	it('defaults', () => {
		expect(type.defaultValue({ ...def, defaultValue: 'https://a.com' })).toBe('https://a.com');
		expect(type.defaultValue(def)).toBeNull();
	});
});
