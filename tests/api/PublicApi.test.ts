import { describe, expect, it } from 'vitest';
import { PublicApi, ApiError } from '../../src/api/PublicApi';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { FakeLineWriter, logLineDeps } from './LogApiFixture';

const person = new EntityType({ id: 'person', name: 'Person', folder: 'People', schema: new Schema(1, []) });
const ann = new EntityRef('person', 'People/Ann.md', 'Ann');

function makeApi(opened: string[] = []): PublicApi {
	return new PublicApi({
		picker: { pick: async () => ann },
		repository: {
			create: async (typeId, name) => new EntityRef(typeId, `People/${name}.md`, name),
			findExact: async (_typeId, name) => (name === 'Ann' ? ann : undefined),
		},
		schemas: { get: (id) => (id === 'person' ? person : undefined), list: () => [person] },
		templates: { renderFrom: async (_type, name, path) => `${path}:${name}` },
		mentions: { resolve: async (text, typeIds) => (text.includes('Ann') ? [{ typeId: typeIds?.[0] ?? 'person', ref: ann, matched: 'Ann', start: 0, end: 3 }] : []) },
		openFile: async (path) => {
			opened.push(path);
		},
		logLines: logLineDeps(new FakeLineWriter()),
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

	it('renders an explicit templatePath and creates with its content', async () => {
		const contents: (string | undefined)[] = [];
		const api = new PublicApi({
			picker: { pick: async () => ann },
			repository: {
				create: async (typeId, name, content) => {
					contents.push(content);
					return new EntityRef(typeId, `People/${name}.md`, name);
				},
				findExact: async () => undefined,
			},
			schemas: { get: (id) => (id === 'person' ? person : undefined), list: () => [person] },
			templates: {
				renderFrom: async (_type, name, path) => {
					if (path.includes('..')) throw new Error('templatePath contains ".."');
					return `${path}:${name}`;
				},
			},
			mentions: { resolve: async () => [] },
			openFile: async () => undefined,
			logLines: logLineDeps(new FakeLineWriter()),
		});
		await api.createEntity('person', 'Bob', ' T/p.md ');
		await api.createEntity('person', 'Cy', '  ');
		await api.createEntity('person', 'Di');
		expect(contents).toEqual(['T/p.md:Bob', undefined, undefined]);
		await expect(api.createEntity('person', 'Ed', '../x.md')).rejects.toThrow(/templatePath/);
		expect(contents).toHaveLength(3);
	});

	it('rejects unknown types, missing entities and empty names', async () => {
		const api = makeApi();
		await expect(api.pickEntities('nope')).rejects.toThrow(ApiError);
		expect(() => api.getSchema('nope')).toThrow(/Unknown entity type/);
		await expect(api.openEntity('person', 'Zed')).rejects.toThrow(/No person named/);
		await expect(api.createEntity('person', '  ')).rejects.toThrow(/must not be empty/);
	});

	it('lists types and resolves mentions through the resolver', async () => {
		const api = makeApi();
		expect(api.listTypes()).toEqual([person]);
		expect((await api.resolveMentions('Ann called', ['person']))[0]?.ref).toBe(ann);
		expect(await api.resolveMentions('nobody')).toEqual([]);
	});
});
