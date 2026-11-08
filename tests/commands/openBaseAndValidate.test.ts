import { describe, expect, it } from 'vitest';
import { OpenBaseCommand } from '../../src/commands/openBase';
import { ValidateEntitiesCommand } from '../../src/commands/validateEntities';
import { EntityType } from '../../src/domain/EntityType';
import { bookType, createFixture } from './CommandFixture';

describe('OpenBaseCommand', () => {
	it('opens the base of the type that owns the active note', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		f.vault.seedNote('Books/Dune.md', {});
		f.state.active = 'Books/Dune.md';
		const command = new OpenBaseCommand(f.context);
		await command.run();
		expect(f.opened).toEqual(['Bases/Book.base']);
		expect(command.id).toBe('open-base');
	});

	it('recognises a note by its entityType frontmatter outside the folder', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		f.vault.seedNote('Elsewhere/x.md', { entityType: 'book' });
		f.state.active = 'Elsewhere/x.md';
		await new OpenBaseCommand(f.context).run();
		expect(f.opened).toEqual(['Bases/Book.base']);
	});

	it('opens the derived default base when no base path is stored', async () => {
		const f = createFixture();
		f.vault.seedNote('Books/Dune.md', {});
		f.state.active = 'Books/Dune.md';
		await new OpenBaseCommand(f.context).run();
		expect(f.opened).toEqual(['Books/Book.base']);
	});

	it('explains when there is no note, no type or no base path', async () => {
		const f = createFixture([new EntityType({ id: 'book', name: '...', folder: 'Books', schema: bookType().schema })]);
		const command = new OpenBaseCommand(f.context);
		await command.run();
		f.vault.seedNote('Other/y.md', {});
		f.state.active = 'Other/y.md';
		await command.run();
		f.vault.seedNote('Books/z.md', {});
		f.state.active = 'Books/z.md';
		await command.run();
		expect(f.notifier.infos).toEqual([
			'Open a note first',
			'This note does not belong to an entity type',
			'... has no base path',
		]);
		expect(f.opened).toEqual([]);
	});
});

describe('ValidateEntitiesCommand', () => {
	it('reports a clean vault', async () => {
		const f = createFixture();
		f.vault.seedNote('Books/a.md', { pages: 10 });
		await new ValidateEntitiesCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['Checked 1 entities: no problems']);
	});

	it('summarises invalid entities, caps the list and writes nothing', async () => {
		const f = createFixture();
		for (let i = 0; i < 8; i++) f.vault.seedNote(`Books/n${i}.md`, { pages: 'many' });
		f.vault.seedNote('Books/ok.md', { pages: 3 });
		await new ValidateEntitiesCommand(f.context).run();
		expect(f.notifier.errors).toHaveLength(1);
		expect(f.notifier.errors[0]).toMatch(/^Checked 9 entities: 8 with problems\./);
		expect(f.notifier.errors[0]).toContain('(and 3 more)');
		expect(await f.vault.frontmatter.read('Books/n0.md')).toEqual({ pages: 'many' });
	});

	it('flags a missing required value', async () => {
		const f = createFixture();
		f.vault.seedNote('Books/a.md', {});
		await new ValidateEntitiesCommand(f.context).run();
		expect(f.notifier.errors[0]).toContain('Pages is required');
	});
});
