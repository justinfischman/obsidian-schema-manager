import { describe, expect, it } from 'vitest';
import { OpenEntityBaseCommand } from '../../src/commands/openEntityBase';
import { EntityType } from '../../src/domain/EntityType';
import { bookType, createFixture } from './CommandFixture';

describe('OpenEntityBaseCommand', () => {
	it('opens the base of the chosen type', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		f.script.choice = 'book';
		const command = new OpenEntityBaseCommand(f.context);
		await command.run();
		expect(f.opened).toEqual(['Bases/Book.base']);
		expect(f.script.choiceItems).toEqual([[{ id: 'book', label: 'Book' }]]);
		expect(command.id).toBe('open-entity-base');
	});

	it('opens nothing when cancelled', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		await new OpenEntityBaseCommand(f.context).run();
		expect(f.opened).toEqual([]);
		expect(f.notifier.infos).toEqual([]);
	});

	it('opens the derived default base when no base path is stored', async () => {
		const f = createFixture();
		f.script.choice = 'book';
		await new OpenEntityBaseCommand(f.context).run();
		expect(f.opened).toEqual(['Books/Book.base']);
	});

	it('says when the type has no base path', async () => {
		const f = createFixture([new EntityType({ id: 'book', name: '...', folder: 'Books', schema: bookType().schema })]);
		f.script.choice = 'book';
		await new OpenEntityBaseCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['... has no base path']);
		expect(f.opened).toEqual([]);
	});

	it('says when there are no entity types', async () => {
		const f = createFixture([]);
		await new OpenEntityBaseCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['No entity types defined']);
		expect(f.script.choiceItems).toEqual([]);
	});

	it('reports a failure to open the file', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		f.script.choice = 'book';
		const failing = { ...f.context, openFile: async (): Promise<void> => { throw new Error('boom'); } };
		await new OpenEntityBaseCommand(failing).run();
		expect(f.notifier.errors).toEqual(['Could not open Bases/Book.base: boom']);
	});
});
