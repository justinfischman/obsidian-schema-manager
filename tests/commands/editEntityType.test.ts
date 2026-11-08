import { describe, expect, it } from 'vitest';
import { EditEntityTypeCommand } from '../../src/commands/editEntityType';
import { EntityType } from '../../src/domain/EntityType';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { bookType, createFixture, type CommandFixture } from './CommandFixture';

type Edit = (props: readonly PropertyDefinition[]) => PropertyDefinition[];

function setup(edit: Edit, seeded = true): CommandFixture {
	const f = createFixture();
	if (seeded) {
		f.vault.seedNote('Books/a.md', { pages: 1, title: 'A' });
		f.vault.seedNote('Books/b.md', { pages: 2, title: 'B' });
	}
	f.script.choice = 'book';
	f.script.schemaEdit = (type) =>
		new EntityType({ ...type, schema: new Schema(type.schema.version, edit(type.schema.properties)) });
	return f;
}

const run = (f: CommandFixture): Promise<void> => new EditEntityTypeCommand(f.context).run();
const rename: Edit = (p) => p.map((d) => (d.id === 'p2' ? { ...d, key: 'name' } : d));
const removeTitle: Edit = (p) => p.filter((d) => d.id !== 'p2');

describe('EditEntityTypeCommand', () => {
	it('has a stable id', () => {
		expect(new EditEntityTypeCommand(createFixture().context).id).toBe('edit-entity-type');
	});

	it('does nothing when the editor is cancelled', async () => {
		const f = setup(rename);
		f.script.schemaEdit = () => undefined;
		await run(f);
		expect(f.saved).toEqual([]);
		expect(f.script.previewPlans).toEqual([]);
	});

	it('does nothing for a no-op diff', async () => {
		const f = setup((p) => [...p]);
		await run(f);
		expect(f.saved).toEqual([]);
		expect(f.script.previewPlans).toEqual([]);
		expect(f.notifier.infos).toContain('No changes to save');
	});

	it('neither migrates nor saves when a destructive diff is declined', async () => {
		const f = setup(removeTitle);
		f.script.preview = { confirmed: false };
		await run(f);
		expect(f.saved).toEqual([]);
		expect(f.context.schemas.get('book')?.schema.version).toBe(1);
		expect(await f.vault.frontmatter.read('Books/a.md')).toMatchObject({ title: 'A' });
	});

	it('migrates a rename, saves and bumps the schema version', async () => {
		const f = setup(rename);
		await run(f);
		expect(await f.vault.frontmatter.read('Books/a.md')).toMatchObject({ name: 'A' });
		expect(f.saved).toHaveLength(1);
		expect(f.saved[0]?.schema.version).toBe(2);
		expect(f.context.schemas.get('book')?.schema.version).toBe(2);
		const records = await f.undoLog.list();
		expect(records).toHaveLength(1);
		expect(records[0]?.schemaBefore).toContain('"version": 1');
	});

	it('emits schema-changed after saving', async () => {
		const f = setup(rename);
		const seen: number[] = [];
		f.events.on('schema-changed', ({ entityType }) => void seen.push(entityType.schema.version));
		await run(f);
		expect(seen).toEqual([2]);
	});

	it('re-plans with the answered policy when the setting is ask (delete)', async () => {
		const f = setup(removeTitle);
		f.script.preview = { confirmed: true, removedPolicy: 'delete' };
		await run(f);
		expect(f.script.previewPlans).toHaveLength(1);
		const first = f.script.previewPlans[0];
		expect(first?.notes.map((n) => n.path)).toEqual(['Books/a.md', 'Books/b.md']);
		expect(first?.operations[0]?.affected).toBe(2);
		expect(await f.vault.frontmatter.read('Books/a.md')).not.toHaveProperty('title');
		expect(f.saved).toHaveLength(1);
	});

	it('keeps values when the answered policy is keep', async () => {
		const f = setup(removeTitle);
		f.script.preview = { confirmed: true, removedPolicy: 'keep' };
		await run(f);
		// The preview counted the deletion case; keeping applies a plan with no note changes.
		expect(f.script.previewPlans[0]?.operations[0]?.affected).toBe(2);
		expect(await f.undoLog.list()).toEqual([]);
		expect(await f.vault.frontmatter.read('Books/a.md')).toMatchObject({ title: 'A' });
		expect(f.saved).toHaveLength(1);
	});

	it('does not save the schema when notes fail to migrate', async () => {
		const f = setup(rename);
		f.vault.failOn('updateFrontmatter', { times: 10 });
		await run(f);
		expect(f.saved).toEqual([]);
		expect(f.context.schemas.get('book')?.schema.version).toBe(1);
		expect(f.notifier.errors.join(' ')).toContain('schema was not saved');
	});

	it('skips the runner for a reorder-only change but still saves', async () => {
		const f = setup((p) => [...p].reverse());
		await run(f);
		expect(f.script.previewPlans).toEqual([]);
		expect(await f.undoLog.list()).toEqual([]);
		expect(f.saved[0]?.schema.version).toBe(2);
	});

	it('does not touch the schema when the type is no longer registered', async () => {
		const f = createFixture([bookType()]);
		f.script.choice = 'missing';
		await run(f);
		expect(f.saved).toEqual([]);
	});

	it('validates the save before migrating any note', async () => {
		const f = setup(rename);
		f.state.validateError = 'schema file is protected';
		await run(f);
		expect(await f.vault.frontmatter.read('Books/a.md')).toMatchObject({ title: 'A' });
		expect(f.script.previewPlans).toEqual([]);
		expect(f.notifier.errors.join(' ')).toContain('protected');
	});

	it('names the undo command when save fails after migrating', async () => {
		const f = setup(rename);
		f.state.saveError = 'disk full';
		await run(f);
		expect(await f.vault.frontmatter.read('Books/a.md')).toMatchObject({ name: 'A' });
		const message = f.notifier.errors.join(' ');
		expect(message).toContain('were migrated');
		expect(message).toContain('Undo last migration');
	});

	it('includes the record id and type name when notes fail', async () => {
		const f = setup(rename);
		f.vault.failOn('updateFrontmatter', { times: 10 });
		await run(f);
		expect(f.notifier.errors.join(' ')).toMatch(/Migration record \S+ for Book/);
	});

	it('refuses a second edit while one is open', async () => {
		const f = setup(rename);
		let release: () => void = () => undefined;
		const gate = new Promise<void>((resolve) => (release = resolve));
		f.context.dialogs.choice.choose = async () => {
			await gate;
			return undefined;
		};
		const first = run(f);
		await run(f);
		expect(f.notifier.infos).toContain('Another schema edit is in progress');
		release();
		await first;
		await run(f);
		expect(f.notifier.infos.filter((m) => m === 'Another schema edit is in progress')).toHaveLength(1);
	});

	it('generates the default base on save when the folder changes and nothing is stored', async () => {
		const f = setup((p) => [...p]);
		f.script.schemaEdit = (type) => new EntityType({ ...type, folder: 'Library' });
		await run(f);
		expect(f.context.schemas.get('book')?.basePath).toBeUndefined();
		expect(await f.vault.reader.exists('Library/Book.base')).toBe(true);
	});

	it('saves new base and template paths and writes the base file', async () => {
		const f = setup((p) => [...p]);
		f.script.schemaEdit = (type) => new EntityType({ ...type, basePath: 'Library/Books.base', templatePath: 'Templates/Book.md' });
		await run(f);
		expect(f.saved[0]).toMatchObject({ basePath: 'Library/Books.base', templatePath: 'Templates/Book.md' });
		expect(f.context.schemas.get('book')?.basePath).toBe('Library/Books.base');
		expect(await f.vault.reader.exists('Library/Books.base')).toBe(true);
	});
});
