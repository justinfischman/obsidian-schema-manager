import { describe, expect, it } from 'vitest';
import { RegenerateBasesCommand } from '../../src/commands/regenerateBases';
import { SyncTemplatesCommand } from '../../src/commands/syncTemplates';
import { bookType, createFixture } from './CommandFixture';

describe('SyncTemplatesCommand', () => {
	it('creates missing templates and summarises', async () => {
		const f = createFixture([bookType({ templatePath: 'Templates/Book.md' })]);
		const command = new SyncTemplatesCommand(f.context);
		await command.run();
		expect(f.notifier.infos).toEqual(['Templates: 1 created, 0 updated, 0 unchanged']);
		expect(await f.vault.exists('Templates/Book.md')).toBe(true);
		expect(command.id).toBe('sync-templates');
	});

	it('counts types without a template path and reports damaged templates', async () => {
		const f = createFixture([bookType({ templatePath: 'Templates/Book.md' })]);
		f.vault.seedNote('Templates/Book.md', {}, '---\n# schema-manager:start\n');
		await new SyncTemplatesCommand(f.context).run();
		expect(f.notifier.errors).toHaveLength(1);
		expect(f.notifier.errors[0]).toContain('Book');
		const g = createFixture();
		await new SyncTemplatesCommand(g.context).run();
		expect(g.notifier.infos[0]).toContain('1 without a template path');
	});
});

describe('RegenerateBasesCommand', () => {
	it('creates bases and reports unchanged on the second run', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		const command = new RegenerateBasesCommand(f.context);
		await command.run();
		await command.run();
		expect(f.notifier.infos).toEqual(['Bases: 1 created', 'Bases: 1 unchanged']);
		expect(command.id).toBe('regenerate-bases');
	});

	it('generates the derived default base for a type without a stored path', async () => {
		const f = createFixture();
		await new RegenerateBasesCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['Bases: 1 created']);
		expect(await f.vault.reader.exists('Books/Book.base')).toBe(true);
	});

	it('warns when user edits force a sibling file', async () => {
		const f = createFixture([bookType({ basePath: 'Bases/Book.base' })]);
		f.vault.seedNote('Bases/Book.base', {}, 'my own base');
		await new RegenerateBasesCommand(f.context).run();
		expect(f.notifier.infos[0]).toBe('Bases: 1 sibling-written');
		expect(f.notifier.errors[0]).toContain('Book.generated.base');
		expect(await f.vault.reader.read('Bases/Book.base')).toBe('my own base');
	});

	it('reports a thrown generator error without aborting', async () => {
		const f = createFixture([bookType({ basePath: '../escape.base' })]);
		await new RegenerateBasesCommand(f.context).run();
		expect(f.notifier.errors).toHaveLength(1);
	});
});
