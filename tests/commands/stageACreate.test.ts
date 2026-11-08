import { describe, expect, it } from 'vitest';
import { EntityCreator } from '../../src/commands/EntityCreator';
import { CreateTypedEntityCommand } from '../../src/commands/createTypedEntity';
import { QuickCreateEntityCommand } from '../../src/commands/quickCreateEntity';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { bookType, createFixture } from './CommandFixture';

const noProps = new EntityType({ id: 'idea', name: 'Idea', folder: 'Ideas', schema: new Schema(1, []) });

describe('EntityCreator', () => {
	it('creates the note and writes the form values', async () => {
		const f = createFixture();
		f.script.edit = { pages: 300 };
		const created = await new EntityCreator(f.context).create(bookType(), 'Dune');
		expect(created?.valuesSaved).toBe(true);
		expect(created?.ref.path).toBe('Books/Dune.md');
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ entityType: 'book', pages: 300 });
	});

	it('creates nothing when the property form is cancelled', async () => {
		const f = createFixture();
		f.script.edit = undefined;
		expect(await new EntityCreator(f.context).create(bookType(), 'Dune')).toBeUndefined();
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
		expect(f.notifier.errors).toEqual([]);
	});

	it('skips the form for a type without properties', async () => {
		const f = createFixture([noProps]);
		f.script.edit = undefined; // would cancel if the form were shown
		const created = await new EntityCreator(f.context).create(noProps, 'Spark');
		expect(created?.ref.path).toBe('Ideas/Spark.md');
	});

	it('picks a unique name instead of overwriting an existing note', async () => {
		const f = createFixture();
		f.vault.seedNote('Books/Dune.md', { entityType: 'book' }, 'original');
		f.script.edit = { pages: 1 };
		const created = await new EntityCreator(f.context).create(bookType(), 'Dune');
		expect(created?.ref.path).toBe('Books/Dune 2.md');
		expect(f.vault.bodyOf('Books/Dune.md')).toBe('original');
	});

	it('reports a creation failure and returns undefined', async () => {
		const f = createFixture();
		f.script.edit = { pages: 1 };
		f.vault.failOn('create');
		expect(await new EntityCreator(f.context).create(bookType(), 'Dune')).toBeUndefined();
		expect(f.notifier.errors.join(' ')).toContain('Could not create Book');
	});

	it('keeps the note and flags valuesSaved false when saving values fails', async () => {
		const f = createFixture();
		f.script.edit = { pages: 1 };
		f.vault.failOn('updateFrontmatter');
		const created = await new EntityCreator(f.context).create(bookType(), 'Dune');
		expect(created?.valuesSaved).toBe(false);
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(true);
	});

	it('does not render the type template into the note body', async () => {
		const f = createFixture([bookType({ templatePath: 'Templates/Book.md' })]);
		f.vault.seedNote('Templates/Book.md', {}, 'TEMPLATE BODY');
		f.script.edit = { pages: 1 };
		const created = await new EntityCreator(f.context).create(bookType({ templatePath: 'Templates/Book.md' }), 'Dune');
		// Pins current behavior: the repository builds frontmatter only.
		expect(f.vault.bodyOf(created!.ref.path)).not.toContain('TEMPLATE BODY');
	});
});

describe('CreateTypedEntityCommand', () => {
	const make = (f: ReturnType<typeof createFixture>) =>
		new CreateTypedEntityCommand('book', 'Book', f.context, new EntityCreator(f.context));

	it('has a stable id and name', () => {
		const f = createFixture();
		expect(make(f).id).toBe('create-entity-book');
		expect(make(f).name).toBe('Create Book');
	});

	it.each([undefined, '', '   '])('creates nothing for name %j', async (answer) => {
		const f = createFixture();
		f.script.prompt = answer;
		f.script.edit = { pages: 1 };
		await make(f).run();
		expect(await f.vault.reader.exists('Books/.md')).toBe(false);
		expect(f.opened).toEqual([]);
		expect(f.notifier.errors).toEqual([]);
	});

	it('creates and opens the note', async () => {
		const f = createFixture();
		f.script.prompt = 'Dune';
		f.script.edit = { pages: 5 };
		await make(f).run();
		expect(f.opened).toEqual(['Books/Dune.md']);
	});

	it('reports an unknown type', async () => {
		const f = createFixture();
		await new CreateTypedEntityCommand('ghost', 'Ghost', f.context, new EntityCreator(f.context)).run();
		expect(f.notifier.errors.join(' ')).toContain('Unknown entity type: ghost');
		expect(f.script.promptTitles).toEqual([]);
	});

	it('does not open the note when the form is cancelled', async () => {
		const f = createFixture();
		f.script.prompt = 'Dune';
		f.script.edit = undefined;
		await make(f).run();
		expect(f.opened).toEqual([]);
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
	});
});

describe('QuickCreateEntityCommand', () => {
	const make = (f: ReturnType<typeof createFixture>) => new QuickCreateEntityCommand(f.context, new EntityCreator(f.context));

	it('creates the typed note from a create result (book:Dune)', async () => {
		const f = createFixture();
		f.script.quick = { kind: 'create', typeId: 'book', name: 'Dune' };
		f.script.edit = { pages: 2 };
		await make(f).run();
		expect(f.opened).toEqual(['Books/Dune.md']);
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ entityType: 'book', pages: 2 });
	});

	it('creates nothing when the dialog is dismissed (Esc / empty)', async () => {
		const f = createFixture();
		f.script.quick = undefined;
		await make(f).run();
		expect(f.script.quickAsked).toBe(1);
		expect(f.opened).toEqual([]);
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
	});

	it('opens an existing entity without creating', async () => {
		const f = createFixture();
		f.script.quick = { kind: 'open', ref: new EntityRef('book', 'Books/Dune.md', 'Dune') };
		await make(f).run();
		expect(f.opened).toEqual(['Books/Dune.md']);
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
	});

	it('says so and does not ask when no types exist', async () => {
		const f = createFixture([]);
		await make(f).run();
		expect(f.notifier.infos).toEqual(['No entity types defined']);
		expect(f.script.quickAsked).toBe(0);
	});

	it('reports an unknown type id and creates nothing', async () => {
		const f = createFixture();
		f.script.quick = { kind: 'create', typeId: 'ghost', name: 'X' };
		await make(f).run();
		expect(f.notifier.errors.join(' ')).toContain('Unknown entity type: ghost');
		expect(f.opened).toEqual([]);
	});

	it('does not open the note when the property form is cancelled', async () => {
		const f = createFixture();
		f.script.quick = { kind: 'create', typeId: 'book', name: 'Dune' };
		f.script.edit = undefined;
		await make(f).run();
		expect(f.opened).toEqual([]);
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
	});
});
