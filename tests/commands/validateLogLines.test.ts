import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../../src/commands/CommandRegistry';
import { ValidateLogLinesCommand } from '../../src/commands/validateLogLines';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { expenseType, field } from '../domain/logs/fixtures';
import { createFixture, type CommandFixture } from './CommandFixture';

const GOOD = '- [ ] Lunch [logType:: expense] [cost:: 9] [people:: [[People/Aaron|Aaron]]]';

function entity(id: string, name: string, folder: string): EntityType {
	return new EntityType({ id, name, folder, schema: new Schema(1, [field('title', 'text')]) });
}

function setup(): CommandFixture {
	const f = createFixture([entity('person', 'Person', 'People'), entity('event', 'Event', 'Events')]);
	f.logTypes.set(expenseType());
	f.vault.seedNote('People/Aaron.md', { entityType: 'person' });
	return f;
}

async function run(f: CommandFixture): Promise<void> {
	await new ValidateLogLinesCommand(f.context).run();
}

describe('ValidateLogLinesCommand', () => {
	it('is registered with a stable id and name', () => {
		const f = setup();
		const match = new CommandRegistry(f.context).commands().filter((c) => c.id === 'validate-log-lines');
		expect(match.map((c) => c.name)).toEqual(['Validate log lines']);
	});

	it('reports a clean vault; any vault write would fail the run', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', {}, `${GOOD}\nplain text`);
		for (const op of ['create', 'write', 'rename'] as const) f.vault.failOn(op, { times: 100 });
		await run(f);
		expect(f.notifier.infos).toEqual(['Checked 1 log lines: no problems']);
		expect(f.notifier.errors).toEqual([]);
	});

	it('does not modify any note', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', {}, `${GOOD}\n- Bad [logType:: nope]`);
		const before = await f.vault.reader.read('Daily/a.md');
		const notes = await f.vault.reader.listNotes('');
		await run(f);
		expect(await f.vault.reader.read('Daily/a.md')).toBe(before);
		expect(await f.vault.reader.listNotes('')).toEqual(notes);
		expect(f.vault.hasFolder('Daily')).toBe(true);
	});

	it('reports an unknown log type with file and line', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', {}, 'x\n- Lunch [logType:: expnse] [cost:: 9]');
		await run(f);
		expect(f.notifier.errors).toEqual(['Checked 1 log lines: 1 with problems. Daily/a.md:2: unknown log type "expnse"']);
	});

	it('reports a typo field and a missing required field', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', {}, '- Lunch [logType:: expense] [cots:: 9]');
		await run(f);
		const message = f.notifier.errors[0] ?? '';
		expect(message).toContain('Daily/a.md:1: cots: Unknown field "cots"');
		expect(message).toContain('Daily/a.md:1: cost: cost is required');
	});

	it('reports a broken entity link', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', {}, '- Lunch [logType:: expense] [cost:: 9] [people:: [[People/Nobody|Nobody]]]');
		await run(f);
		expect(f.notifier.errors[0]).toContain('Daily/a.md:1: people: broken link [[People/Nobody|Nobody]]');
	});

	it('skips frontmatter and code-block lines and files without the marker', async () => {
		const f = setup();
		f.vault.seedNote('Daily/a.md', { note: '[logType:: nope]' }, ['```', '- X [logType:: nope]', '```', GOOD].join('\n'));
		f.vault.seedNote('Daily/b.md', {}, 'no log lines here');
		await run(f);
		expect(f.notifier.infos).toEqual(['Checked 1 log lines: no problems']);
	});

	it('caps the reported problems and summarizes the rest', async () => {
		const f = setup();
		const lines = Array.from({ length: 8 }, (_, i) => `- L${i} [logType:: nope]`).join('\n');
		f.vault.seedNote('Daily/a.md', {}, lines);
		await run(f);
		const message = f.notifier.errors[0] ?? '';
		expect(message.startsWith('Checked 8 log lines: 8 with problems.')).toBe(true);
		expect(message.endsWith('(and 3 more)')).toBe(true);
	});
});
