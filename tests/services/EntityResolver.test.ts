import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { EntityResolver, type EntityLookup } from '../../src/services/EntityResolver';
import { EventBus } from '../../src/services/EventBus';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';

const person = new EntityType({ id: 'person', name: 'Person', folder: 'People', schema: new Schema(1, []) });

class StubLookup implements EntityLookup {
	readonly calls: Array<[string, string]> = [];
	constructor(private readonly known: readonly EntityRef[]) {}
	findExact(typeId: string, name: string): Promise<EntityRef | undefined> {
		this.calls.push([typeId, name]);
		return Promise.resolve(this.known.find((r) => r.entityTypeId === typeId && r.name === name));
	}
}

function build(known: readonly EntityRef[] = []): { resolver: EntityResolver; lookup: StubLookup } {
	const registry = new SchemaRegistry(new EventBus());
	registry.load([person]);
	const lookup = new StubLookup(known);
	return { resolver: new EntityResolver(registry, lookup), lookup };
}

describe('EntityResolver', () => {
	it('opens an existing entity', async () => {
		const ref = new EntityRef('person', 'People/Ada.md', 'Ada');
		const { resolver } = build([ref]);
		expect(await resolver.resolve('Person: Ada')).toEqual({ kind: 'open', ref });
	});

	it('offers create when missing, matching type by id or name case-insensitively', async () => {
		const { resolver } = build();
		expect(await resolver.resolve('  PERSON :  Grace  ')).toEqual({
			kind: 'create',
			entityType: person,
			name: 'Grace',
		});
	});

	it('splits on the first colon only', async () => {
		const { resolver, lookup } = build();
		await resolver.resolve('person: Re: Work');
		expect(lookup.calls).toEqual([['person', 'Re: Work']]);
	});

	it.each([
		['no colon', 'Person Ada'],
		['unknown type', 'Robot: R2'],
		['empty type', ': Ada'],
		['empty name', 'Person:   '],
	])('is invalid for %s without a lookup', async (_label, text) => {
		const { resolver, lookup } = build();
		const result = await resolver.resolve(text);
		expect(result.kind).toBe('invalid');
		expect(lookup.calls).toEqual([]);
	});
});
