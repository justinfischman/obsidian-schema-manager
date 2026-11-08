import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { PropertyTypeRegistry } from '../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../src/domain/properties/TextPropertyType';
import { EntityRepository } from '../../src/services/EntityRepository';
import { EventBus } from '../../src/services/EventBus';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { InMemoryVault } from '../fakes/InMemoryVault';

function def(id: string, overrides: Partial<PropertyDefinition> = {}): PropertyDefinition {
	return { id, key: id, label: id, typeId: 'text', required: false, options: {}, ...overrides };
}

function makeType(id: string, folder: string): EntityType {
	return new EntityType({
		id,
		name: id,
		folder,
		schema: new Schema(1, [def('status', { defaultValue: 'new' })]),
	});
}

describe('EntityRepository', () => {
	let vault: InMemoryVault;
	let repo: EntityRepository;

	beforeEach(() => {
		vault = new InMemoryVault();
		const schemas = new SchemaRegistry(new EventBus());
		schemas.load([makeType('person', 'People'), makeType('project', 'Projects/{name}')]);
		const propertyTypes = new PropertyTypeRegistry();
		propertyTypes.register(new TextPropertyType());
		repo = new EntityRepository(vault.reader, vault.writer, vault.frontmatter, schemas, propertyTypes);
	});

	const names = (refs: { name: string }[]): string[] => refs.map((r) => r.name);

	it('creates in the type folder with entityType and schema defaults', async () => {
		const ref = await repo.create('person', 'Ada');
		expect(ref.path).toBe('People/Ada.md');
		expect(ref.name).toBe('Ada');
		expect(await vault.frontmatter.read('People/Ada.md')).toEqual({ entityType: 'person', status: 'new' });
		expect(vault.hasFolder('People')).toBe(true);
	});

	it('writes the given content instead of generated frontmatter', async () => {
		const ref = await repo.create('person', 'Ada', '---\nentityType: "person"\n---\nBody\n');
		expect(await vault.reader.read(ref.path)).toBe('---\nentityType: "person"\n---\nBody\n');
	});

	it('uses a {name} folder pattern and sanitises the name', async () => {
		const ref = await repo.create('project', 'A/B: plan');
		expect(ref.name).toBe('A-B- plan');
		expect(ref.path).toBe('Projects/A-B- plan/A-B- plan.md');
		await expect(repo.create('person', '  ')).rejects.toThrow(/empty/);
	});

	it('gives colliding names a unique suffix and returns the real ref', async () => {
		await repo.create('person', 'Ada');
		const second = await repo.create('person', 'ada');
		const third = await repo.create('person', 'Ada');
		expect(second.name).toBe('ada 2');
		expect(third.name).toBe('Ada 3');
		expect(names(await repo.list('person'))).toEqual(['Ada', 'ada 2', 'Ada 3']);
	});

	it('lists entities at any depth, only inside the type folder', async () => {
		vault.seedNote('People/Ada.md');
		vault.seedNote('People/Team/Deep/Bob.md');
		vault.seedNote('Elsewhere/Eve.md', { entityType: 'person' });
		const refs = await repo.list('person');
		expect(refs.map((r) => r.path)).toEqual(['People/Ada.md', 'People/Team/Deep/Bob.md']);
		expect(names(refs)).toEqual(['Ada', 'Bob']);
	});

	it('ranks exact name, then alias, then fuzzy', async () => {
		vault.seedNote('People/Bob.md', {});
		vault.seedNote('People/Robert.md', { aliases: ['Bob'] });
		vault.seedNote('People/Bobby.md', {});
		vault.seedNote('People/Brian Obi.md', {});
		vault.seedNote('People/Zed.md', {});
		expect(names(await repo.find('person', 'bob'))).toEqual(['Bob', 'Robert', 'Bobby', 'Brian Obi']);
	});

	it('finds an exact name or alias ignoring case', async () => {
		vault.seedNote('People/Robert.md', { aliases: ['Bob', 7] });
		expect((await repo.findExact('person', 'ROBERT'))?.name).toBe('Robert');
		expect((await repo.findExact('person', 'bob'))?.name).toBe('Robert');
		expect(await repo.findExact('person', 'Rob')).toBeUndefined();
	});

	it('reports misplaced notes without moving them', async () => {
		vault.seedNote('Projects/Alpha/Alpha.md', { entityType: 'project' });
		vault.seedNote('Projects/Stray.md', { entityType: 'project' });
		vault.seedNote('Projects/Plain.md', {});
		const misplaced = await repo.misplaced('project');
		expect(misplaced.map((r) => r.path)).toEqual(['Projects/Stray.md']);
		expect(await vault.exists('Projects/Stray.md')).toBe(true);
	});

	it('rejects an unsafe schema property key before writing anything', async () => {
		const bad = new EntityType({
			id: 'bad',
			name: 'bad',
			folder: 'Bad',
			schema: new Schema(1, [def('x', { key: 'a: b\nevil' })]),
		});
		const schemas = new SchemaRegistry(new EventBus());
		schemas.load([bad]);
		const types = new PropertyTypeRegistry();
		types.register(new TextPropertyType());
		const badRepo = new EntityRepository(vault.reader, vault.writer, vault.frontmatter, schemas, types);
		await expect(badRepo.create('bad', 'Ada')).rejects.toThrow(/Unsafe property key/);
		expect(vault.hasFolder('Bad')).toBe(false);
		expect(await vault.listNotes('')).toEqual([]);
	});

	it('rejects names that are empty after sanitising, including dot names', async () => {
		for (const name of ['', '..', '.', ' . . ', '\u0001\u0002', '...  ']) {
			await expect(repo.create('person', name)).rejects.toThrow(/empty/);
		}
	});

	it('strips control characters and trailing dots and spaces', async () => {
		expect((await repo.create('person', 'A\u0000d\u001fa. . ')).name).toBe('Ada');
	});

	it('suffixes Windows reserved device names and caps the length', async () => {
		expect((await repo.create('person', 'con')).name).toBe('con-');
		expect((await repo.create('person', 'LPT3')).name).toBe('LPT3-');
		expect((await repo.create('person', 'x'.repeat(300))).name).toHaveLength(120);
	});

	it('treats names case-insensitively when making them unique', async () => {
		vault.seedNote('People/ADA.md');
		expect((await repo.create('person', 'ada')).name).toBe('ada 2');
	});

	it('refuses to list a type whose folder has no fixed part', async () => {
		const schemas = new SchemaRegistry(new EventBus());
		schemas.load([makeType('loose', '{name}')]);
		const types = new PropertyTypeRegistry();
		types.register(new TextPropertyType());
		const looseRepo = new EntityRepository(vault.reader, vault.writer, vault.frontmatter, schemas, types);
		await expect(looseRepo.list('loose')).rejects.toThrow(/no fixed folder/);
	});

	it('throws for an unknown type', async () => {
		await expect(repo.list('nope')).rejects.toThrow(/Unknown entity type/);
		await expect(repo.create('nope', 'x')).rejects.toThrow(/Unknown entity type/);
		await expect(repo.find('nope', 'x')).rejects.toThrow(/Unknown entity type/);
		await expect(repo.misplaced('nope')).rejects.toThrow(/Unknown entity type/);
	});

	it('propagates a create failure and leaves no note', async () => {
		vault.failOn('create');
		await expect(repo.create('person', 'Ada')).rejects.toThrow(/Injected create failure/);
		expect(await repo.list('person')).toEqual([]);
		expect((await repo.create('person', 'Ada')).name).toBe('Ada');
	});
});
