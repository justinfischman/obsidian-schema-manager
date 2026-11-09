import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../../src/commands/CommandRegistry';
import { CreateEntityCommand } from '../../src/commands/createEntity';
import { InsertEntityLinkCommand } from '../../src/commands/insertEntityLink';
import { ManageEntityTypesCommand } from '../../src/commands/manageEntityTypes';
import { OpenEntityCommand } from '../../src/commands/openEntity';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { createFixture } from './CommandFixture';

const ref = new EntityRef('book', 'Books/Dune.md', 'Dune');

describe('OpenEntityCommand and InsertEntityLinkCommand', () => {
	it('opens the picked note', async () => {
		const f = createFixture();
		f.script.pick = { kind: 'selection', refs: [ref] };
		await new OpenEntityCommand(f.context).run();
		expect(f.opened).toEqual(['Books/Dune.md']);
	});

	it('inserts links, or copies them without an editor', async () => {
		const f = createFixture();
		f.script.pick = { kind: 'selection', refs: [ref] };
		await new InsertEntityLinkCommand(f.context).run();
		f.state.hasEditor = false;
		await new InsertEntityLinkCommand(f.context).run();
		expect(f.inserted).toEqual(['[[Books/Dune|Dune]]']);
		expect(f.clipboard).toEqual(['[[Books/Dune|Dune]]']);
	});
});

describe('CreateEntityCommand', () => {
	it('creates the note, fills values and opens it', async () => {
		const f = createFixture();
		f.script.pick = { kind: 'create', typeId: 'book', name: 'Dune' };
		f.script.edit = { pages: 412 };
		await new CreateEntityCommand(f.context).run();
		expect(f.opened).toEqual(['Books/Dune.md']);
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ entityType: 'book', pages: 412 });
	});

	it('reports the created path when filling properties fails', async () => {
		const f = createFixture();
		f.script.pick = { kind: 'create', typeId: 'book', name: 'Dune' };
		f.script.edit = { pages: 1 };
		f.vault.failOn('updateFrontmatter');
		await new CreateEntityCommand(f.context).run();
		expect(f.notifier.errors.join(' ')).toContain('Books/Dune.md');
		expect(f.opened).toEqual([]);
	});
});

describe('new entity type validation', () => {
	const make = (id: string, name: string, folder: string): EntityType =>
		new EntityType({ id, name, folder, schema: new Schema(1, []) });

	it.each([
		['Movie', 'books', 'overlaps'],
		['Movie', 'Books/Sub', 'overlaps'],
		['Movie', '', 'folder'],
		['Mo{vie}', 'Movie', 'must not contain'],
	])('rejects the editor result %s / %s', async (name, folder, expected) => {
		const f = createFixture();
		f.script.choice = 'new';
		f.script.prompt = 'Movie';
		f.script.schemaEdit = (type) => make(type.id, name, folder);
		await new ManageEntityTypesCommand(f.context).run();
		expect(f.saved).toEqual([]);
		expect(f.notifier.errors.join(' ')).toContain(expected);
	});

	it('rejects a changed id', async () => {
		const f = createFixture();
		f.script.choice = 'new';
		f.script.prompt = 'Movie';
		f.script.schemaEdit = () => make('other', 'Movie', 'Movies');
		await new ManageEntityTypesCommand(f.context).run();
		expect(f.saved).toEqual([]);
	});
});

describe('CommandRegistry', () => {
	it('registers fourteen commands with unique ids', () => {
		const added: { id: string }[] = [];
		new CommandRegistry(createFixture().context).register({ addCommand: (c) => added.push(c) });
		expect(new Set(added.map((c) => c.id)).size).toBe(14);
	});
});
