import { describe, expect, it } from 'vitest';
import { PublicApi, ApiError } from '../../src/api/PublicApi';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';

const person = new EntityType({ id: 'person', name: 'Person', folder: 'People', schema: new Schema(1, []) });
const ann = new EntityRef('person', 'People/Ann.md', 'Ann');

function makeApi(opened: string[] = []): PublicApi {
	return new PublicApi({
		picker: { pick: async () => ann },
		repository: {
			create: async (typeId, name) => new EntityRef(typeId, `People/${name}.md`, name),
			findExact: async (_typeId, name) => (name === 'Ann' ? ann : undefined),
		},
		schemas: { get: (id) => (id === 'person' ? person : undefined) },
		openFile: async (path) => {
			opened.push(path);
		},
	});
}

describe('PublicApi', () => {
	it('delegates pick, create, open and getSchema', async () => {
		const opened: string[] = [];
		const api = makeApi(opened);
		expect(await api.pickEntities('person')).toBe(ann);
		expect((await api.createEntity('person', 'Bob')).path).toBe('People/Bob.md');
		await api.openEntity('person', 'Ann');
		expect(opened).toEqual(['People/Ann.md']);
		expect(api.getSchema('person')).toBe(person);
	});

	it('rejects unknown types, missing entities and empty names', async () => {
		const api = makeApi();
		await expect(api.pickEntities('nope')).rejects.toThrow(ApiError);
		expect(() => api.getSchema('nope')).toThrow(/Unknown entity type/);
		await expect(api.openEntity('person', 'Zed')).rejects.toThrow(/No person named/);
		await expect(api.createEntity('person', '  ')).rejects.toThrow(/must not be empty/);
	});
});
