import { describe, expect, it } from 'vitest';
import { CommandRegistry } from '../../src/commands/CommandRegistry';
import { InsertLogLineCommand } from '../../src/commands/insertLogLine';
import { expenseType } from '../domain/logs/fixtures';
import { createFixture } from './CommandFixture';

const LINE = '- [ ] Lunch [logType:: expense] [cost:: 9]';

describe('InsertLogLineCommand', () => {
	it('is registered once with stable ids and no per-type commands', () => {
		const f = createFixture();
		f.logTypes.set(expenseType());
		const matches = new CommandRegistry(f.context).commands().filter((c) => c.id.includes('log'));
		expect(matches.map((c) => [c.id, c.name])).toEqual([
			['insert-log-line', 'Insert log line'],
			['validate-log-lines', 'Validate log lines'],
		]);
	});

	it('says so when no log type exists', async () => {
		const f = createFixture();
		await new InsertLogLineCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['No log types defined']);
		expect(f.script.logAsked).toEqual([]);
	});

	it('inserts the composed line byte for byte and passes the daily note date', async () => {
		const f = createFixture();
		f.logTypes.set(expenseType());
		f.state.active = 'Daily/2026-01-01.md';
		f.script.choice = 'expense';
		f.script.logLine = LINE;
		await new InsertLogLineCommand(f.context).run();
		expect(f.inserted).toEqual([LINE]);
		expect(f.script.logAsked).toEqual([
			{ typeId: 'expense', noteDate: '2026-01-01', defaultDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string },
		]);
	});

	it('copies the line to the clipboard without an editor', async () => {
		const f = createFixture();
		f.logTypes.set(expenseType());
		f.state.hasEditor = false;
		f.script.choice = 'expense';
		f.script.logLine = LINE;
		await new InsertLogLineCommand(f.context).run();
		expect(f.clipboard).toEqual([LINE]);
		expect(f.notifier.infos).toEqual(['No active editor. Log line copied to the clipboard.']);
	});

	it('does nothing when the type choice or the form is cancelled', async () => {
		const f = createFixture();
		f.logTypes.set(expenseType());
		await new InsertLogLineCommand(f.context).run();
		f.script.choice = 'expense';
		await new InsertLogLineCommand(f.context).run();
		expect(f.inserted).toEqual([]);
		expect(f.clipboard).toEqual([]);
	});
});
