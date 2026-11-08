import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { UnknownEntityTypeError } from '../../src/services/EntityRepository';
import { MentionResolver } from '../../src/services/MentionResolver';

const type = (id: string, folder: string): EntityType =>
	new EntityType({ id, name: id, folder, schema: new Schema(1, []) });

const entities: Record<string, { name: string; aliases: string[] }[]> = {
	person: [
		{ name: 'Ann Lee', aliases: ['annie'] },
		{ name: 'Ann', aliases: [] },
		{ name: 'Al', aliases: [] },
	],
	place: [{ name: 'Paris', aliases: ['the city of light'] }],
};

function makeResolver(): MentionResolver {
	const aliases = new Map<string, string[]>();
	return new MentionResolver(
		{ list: () => [type('person', 'People'), type('place', 'Places')] },
		{
			list: async (typeId) =>
				(entities[typeId] ?? []).map((e) => {
					const ref = new EntityRef(typeId, `${typeId}/${e.name}.md`, e.name);
					aliases.set(ref.path, e.aliases);
					return ref;
				}),
			aliasesOf: async (path) => aliases.get(path) ?? [],
		},
	);
}

describe('MentionResolver', () => {
	it('finds names and aliases case-insensitively, keeping the text as written', async () => {
		const found = await makeResolver().resolve('Met ANNIE in paris.');
		expect(found.map((m) => [m.ref.name, m.matched, m.start, m.end])).toEqual([
			['Ann Lee', 'ANNIE', 4, 9],
			['Paris', 'paris', 13, 18],
		]);
	});

	it('matches whole words only and skips candidates under three letters', async () => {
		expect(await makeResolver().resolve('Annabel and Parisian, Al')).toEqual([]);
	});

	it('lets the longest candidate win and never overlaps', async () => {
		const found = await makeResolver().resolve('Ann Lee met Ann');
		expect(found.map((m) => [m.ref.name, m.start])).toEqual([
			['Ann Lee', 0],
			['Ann', 12],
		]);
	});

	it('reports every occurrence of a candidate', async () => {
		expect(await makeResolver().resolve('Paris, Paris')).toHaveLength(2);
	});

	it('filters by type and rejects unknown types', async () => {
		const resolver = makeResolver();
		const found = await resolver.resolve('Ann in Paris', ['place']);
		expect(found.map((m) => m.typeId)).toEqual(['place']);
		await expect(resolver.resolve('x', ['nope'])).rejects.toThrow(UnknownEntityTypeError);
	});
});
