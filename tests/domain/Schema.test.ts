import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { PropertyTypeRegistry } from '../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../src/domain/properties/TextPropertyType';

function def(id: string, overrides: Partial<PropertyDefinition> = {}): PropertyDefinition {
	return { id, key: id, label: id, typeId: 'text', required: false, options: {}, ...overrides };
}

function registry(): PropertyTypeRegistry {
	const r = new PropertyTypeRegistry();
	r.register(new TextPropertyType());
	return r;
}

describe('Schema constructor', () => {
	it('rejects duplicate ids and keys', () => {
		expect(() => new Schema(1, [def('a'), def('a', { key: 'b' })])).toThrow(/id/);
		expect(() => new Schema(1, [def('a'), def('b', { key: 'a' })])).toThrow(/key/);
	});

	it('freezes the property list', () => {
		const s = new Schema(1, [def('a')]);
		expect(Object.isFrozen(s.properties)).toBe(true);
	});
});

describe('Schema.validate', () => {
	it('fills defaults for missing keys', () => {
		const s = new Schema(1, [def('a', { defaultValue: 'x' }), def('b')]);
		expect(s.validate({}, registry())).toEqual({ values: { a: 'x', b: null }, errors: [] });
	});

	it('coerces present values', () => {
		const s = new Schema(1, [def('a')]);
		expect(s.validate({ a: 5 }, registry()).values.a).toBe('5');
	});

	it('reports required-but-empty, for missing and empty values', () => {
		const s = new Schema(1, [def('a', { required: true })]);
		expect(s.validate({}, registry()).errors.map((e) => e.key)).toEqual(['a']);
		expect(s.validate({ a: '' }, registry()).errors.map((e) => e.key)).toEqual(['a']);
		expect(s.validate({ a: 'ok' }, registry()).errors).toEqual([]);
	});

	it('reports coerce failure and keeps the original value', () => {
		const s = new Schema(1, [def('a')]);
		const result = s.validate({ a: { nested: 1 } }, registry());
		expect(result.errors).toEqual([{ key: 'a', message: 'Cannot convert to text' }]);
		expect(result.values.a).toEqual({ nested: 1 });
	});

	it('throws for an unregistered type', () => {
		const s = new Schema(1, [def('a', { typeId: 'nope' })]);
		expect(() => s.validate({}, registry())).toThrow(/Unknown property type/);
	});
});

describe('Schema.diff', () => {
	it('is empty for identical schemas', () => {
		const s = new Schema(1, [def('a'), def('b')]);
		expect(s.diff(new Schema(2, [def('a'), def('b')])).isEmpty()).toBe(true);
	});

	it('detects add and remove by id', () => {
		const older = new Schema(1, [def('a'), def('b')]);
		const newer = new Schema(2, [def('a'), def('c')]);
		expect(older.diff(newer).operations).toEqual([
			{ kind: 'remove', property: def('b') },
			{ kind: 'add', property: def('c') },
		]);
	});

	it('detects rename, retype, and both for one property', () => {
		const older = new Schema(1, [def('a')]);
		const newer = new Schema(2, [def('a', { key: 'z', typeId: 'number' })]);
		expect(older.diff(newer).operations).toEqual([
			{ kind: 'rename', propertyId: 'a', fromKey: 'a', toKey: 'z' },
			{ kind: 'retype', propertyId: 'a', key: 'z', fromTypeId: 'text', toTypeId: 'number' },
		]);
	});

	it('detects default changes with deep equality', () => {
		const older = new Schema(1, [def('a', { defaultValue: ['x', 'y'] }), def('b', { defaultValue: ['q'] })]);
		const newer = new Schema(2, [def('a', { defaultValue: ['x', 'y'] }), def('b', { defaultValue: ['q', 'r'] })]);
		expect(older.diff(newer).operations).toEqual([
			{ kind: 'defaultChange', propertyId: 'b', key: 'b', from: ['q'], to: ['q', 'r'] },
		]);
		const added = new Schema(2, [def('a', { defaultValue: 'x' })]);
		expect(new Schema(1, [def('a')]).diff(added).summarize()).toEqual({ defaultChange: 1 });
	});

	it('detects a moved property as a reorder', () => {
		const older = new Schema(1, [def('a'), def('b'), def('c')]);
		const newer = new Schema(2, [def('b'), def('c'), def('a')]);
		expect(older.diff(newer).operations).toEqual([
			{ kind: 'reorder', propertyId: 'a', fromIndex: 0, toIndex: 2 },
		]);
	});

	it('ignores index shifts caused only by adds and removes', () => {
		const older = new Schema(1, [def('a'), def('b')]);
		const newer = new Schema(2, [def('n'), def('a'), def('b')]);
		expect(older.diff(newer).summarize()).toEqual({ add: 1 });
	});

	it('orders operations: removes, adds, renames, retypes, defaults, reorders', () => {
		const older = new Schema(1, [def('a'), def('b'), def('c'), def('d', { defaultValue: 'x' }), def('e')]);
		const newer = new Schema(2, [
			def('e'),
			def('n'),
			def('a', { key: 'a2' }),
			def('c', { typeId: 'number' }),
			def('d', { defaultValue: 'y' }),
		]);
		expect(older.diff(newer).operations.map((o) => o.kind)).toEqual([
			'remove',
			'add',
			'rename',
			'retype',
			'defaultChange',
			'reorder',
		]);
	});
});
