import { describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { PropertyTypeRegistry } from '../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../src/domain/properties/TextPropertyType';
import { BaseContentBuilder } from '../../src/services/bases/BaseContentBuilder';
import { EntityRepository } from '../../src/services/EntityRepository';
import { EventBus } from '../../src/services/EventBus';
import { MentionResolver } from '../../src/services/MentionResolver';
import { CONFIG_FOLDER, entitiesRootProblem } from '../../src/services/safePaths';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { InMemoryVault } from '../fakes/InMemoryVault';

const type = (id: string, folder: string): EntityType =>
	new EntityType({ id, name: id, folder, schema: new Schema(1, []) });

describe('EntityType with an entities root', () => {
	it('keeps the stored folder relative and exposes the vault folder', () => {
		const placed = type('person', 'People').withRoot('Notes/');
		expect(placed.folder).toBe('People');
		expect(placed.root).toBe('Notes');
		expect(placed.vaultFolder).toBe('Notes/People');
		expect(type('person', 'People').vaultFolder).toBe('People');
	});

	it('applies the root to folderFor, owns and the derived base path', () => {
		const placed = type('person', 'People/{name}').withRoot('Notes');
		expect(placed.folderFor('Ada')).toBe('Notes/People/Ada');
		expect(placed.owns('Notes/People/Ada/Ada.md', {})).toBe(true);
		expect(placed.owns('People/Ada/Ada.md', {})).toBe(false);
		expect(type('person', 'People').withRoot('Notes').effectiveBasePath).toBe('Notes/People/person.base');
	});

	it('writes the root-aware folder into generated bases', () => {
		const content = new BaseContentBuilder('entityType').build(type('person', 'People').withRoot('Notes'));
		expect(content).toContain(`file.inFolder("Notes/People")`);
	});
});

describe('SchemaRegistry.setRoot', () => {
	it('re-places loaded and later-set types without a reload', () => {
		const registry = new SchemaRegistry(new EventBus());
		registry.load([type('a', 'A')]);
		registry.setRoot('Root');
		registry.set(type('b', 'B'));
		expect(registry.get('a')?.vaultFolder).toBe('Root/A');
		expect(registry.get('b')?.vaultFolder).toBe('Root/B');
		registry.setRoot('');
		expect(registry.get('a')?.vaultFolder).toBe('A');
	});
});

describe('EntityRepository with an entities root', () => {
	function setup(root: string): { vault: InMemoryVault; repo: EntityRepository; schemas: SchemaRegistry } {
		const vault = new InMemoryVault();
		const schemas = new SchemaRegistry(new EventBus());
		schemas.setRoot(root);
		schemas.load([type('person', 'People'), type('project', 'Projects/{name}')]);
		const propertyTypes = new PropertyTypeRegistry();
		propertyTypes.register(new TextPropertyType());
		return { vault, schemas, repo: new EntityRepository(vault.reader, vault.writer, vault.frontmatter, schemas, propertyTypes) };
	}

	it('creates, lists and resolves mentions inside the root', async () => {
		const { vault, repo, schemas } = setup('Notes');
		const ref = await repo.create('person', 'Ada');
		expect(ref.path).toBe('Notes/People/Ada.md');
		expect(vault.hasFolder('Notes/People')).toBe(true);
		await vault.writer.create('People/Old.md', '---\nentityType: "person"\n---\n');
		expect((await repo.list('person')).map((r) => r.name)).toEqual(['Ada']);
		const resolver = new MentionResolver(schemas, repo);
		expect((await resolver.resolve('met Ada today')).map((m) => m.ref.path)).toEqual(['Notes/People/Ada.md']);
	});

	it('uses the root for placeholder folders and misplaced detection', async () => {
		const { vault, repo } = setup('Notes');
		const ref = await repo.create('project', 'Apollo');
		expect(ref.path).toBe('Notes/Projects/Apollo/Apollo.md');
		await vault.writer.create('Notes/Projects/Wrong/Gemini.md', '---\nentityType: "project"\n---\n');
		expect((await repo.misplaced('project')).map((r) => r.path)).toEqual(['Notes/Projects/Wrong/Gemini.md']);
	});

	it('leaves existing notes where they are when the root changes', async () => {
		const { vault, repo, schemas } = setup('');
		await repo.create('person', 'Ada');
		schemas.setRoot('Notes');
		expect(await vault.reader.exists('People/Ada.md')).toBe(true);
		expect(await repo.list('person')).toEqual([]);
	});
});

describe('entitiesRootProblem', () => {
	it('accepts blank, nested and trailing-slash roots', () => {
		for (const ok of ['', 'Notes', 'Notes/Sub', 'Notes/']) expect(entitiesRootProblem(ok)).toBeNull();
	});

	it('rejects unsafe roots', () => {
		for (const bad of ['..', 'a/../b', '/abs', 'a\\b', '.schema-manager', CONFIG_FOLDER, `x/${CONFIG_FOLDER}/y`]) {
			expect(entitiesRootProblem(bad)).not.toBeNull();
		}
	});
});
