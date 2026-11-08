import { describe, expect, it } from 'vitest';
import { LogDateRule } from '../../../src/domain/logs/LogDateRule';
import { LogLineFormatter } from '../../../src/domain/logs/LogLineFormatter';
import { LogLineParser } from '../../../src/domain/logs/LogLineParser';
import { LogLineValidator } from '../../../src/domain/logs/LogLineValidator';
import { expenseType, registry } from './fixtures';

const formatter = new LogLineFormatter(registry);

function lineWith(date: { date?: string; noteDate?: string }, values = {}, dateKey?: string): string {
	const result = formatter.format(expenseType({ dateKey }), { description: 'd', values: { cost: 1, ...values }, ...date });
	if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
	return result.line;
}

describe('LogDateRule.isoDateFromFileName', () => {
	it('reads ISO daily note names only', () => {
		expect(LogDateRule.isoDateFromFileName('Daily/2024-05-01.md')).toBe('2024-05-01');
		expect(LogDateRule.isoDateFromFileName('2024-05-01.md')).toBe('2024-05-01');
		expect(LogDateRule.isoDateFromFileName('Daily\\2024-05-01.md')).toBe('2024-05-01');
		expect(LogDateRule.isoDateFromFileName('Notes/2024-05-01 meeting.md')).toBeUndefined();
		expect(LogDateRule.isoDateFromFileName('Notes/05-01-2024.md')).toBeUndefined();
		expect(LogDateRule.isoDateFromFileName('Notes/2024-13-45.md')).toBeUndefined();
		expect(LogDateRule.isoDateFromFileName('2024-05-01.txt')).toBeUndefined();
	});
});

describe('LogDateRule.resolve', () => {
	const rule = new LogDateRule('on');

	it('prefers own, then inline, then note, then fallback', () => {
		const all = { own: '2024-01-01', inline: '2024-02-02', noteDate: '2024-03-03', fallback: '2024-04-04' };
		expect(rule.resolve(all)).toEqual({ kind: 'own', date: '2024-01-01' });
		expect(rule.resolve({ ...all, own: null })).toEqual({ kind: 'inline', date: '2024-02-02' });
		expect(rule.resolve({ ...all, own: '', inline: undefined })).toEqual({ kind: 'note', date: '2024-03-03' });
		expect(rule.resolve({ fallback: '2024-04-04' })).toEqual({ kind: 'fallback', date: '2024-04-04' });
		expect(rule.resolve({})).toEqual({ kind: 'none' });
	});

	it('flags the first date that is not a real calendar date', () => {
		expect(rule.resolve({ noteDate: '2024-02-30' })).toMatchObject({ kind: 'invalid' });
		expect(rule.resolve({ fallback: 'yesterday' })).toMatchObject({ kind: 'invalid' });
	});

	it('takes the date part of a datetime value and none without a key', () => {
		expect(rule.ownDate({ on: '2024-05-01T10:30' })).toBe('2024-05-01');
		expect(rule.ownDate({})).toBeNull();
		expect(new LogDateRule().ownDate({ on: '2024-05-01' })).toBeNull();
	});
});

describe('log line dates', () => {
	it('writes [date::] outside a daily note and nothing inside one', () => {
		expect(lineWith({ date: '2024-05-01' })).toContain('[logType:: expense] [date:: 2024-05-01] [cost:: 1]');
		expect(lineWith({ date: '2024-05-01', noteDate: '2024-04-30' })).not.toContain('date::');
		expect(lineWith({})).not.toContain('date::');
	});

	it('lets the type\'s own date field override both', () => {
		const text = lineWith({ date: '2024-05-01', noteDate: '2024-04-30' }, { on: '2023-12-25' }, 'on');
		expect(text).not.toContain('[date::');
		expect(text).toContain('[on:: 2023-12-25]');
		const parsed = new LogLineParser().parse(text);
		const result = new LogLineValidator(registry).validate(parsed, expenseType({ dateKey: 'on' }), '2024-04-30');
		expect(result.date).toBe('2023-12-25');
	});

	it('reports an invalid date on write and on read', () => {
		const bad = formatter.format(expenseType(), { description: 'd', values: { cost: 1 }, date: '2024-02-31' });
		expect(bad.ok).toBe(false);
		const invalidNote = formatter.format(expenseType(), { description: 'd', values: { cost: 1 }, noteDate: 'x' });
		expect(invalidNote.ok).toBe(false);
		const parsed = new LogLineParser().parse('- [ ] d [logType:: expense] [date:: 2024-99-01] [cost:: 1]');
		const result = new LogLineValidator(registry).validate(parsed, expenseType());
		expect(result.issues.map((i) => i.key)).toEqual(['date']);
		expect(result.date).toBeUndefined();
	});

	it('reads the date from the line, else the note, else none', () => {
		const validator = new LogLineValidator(registry);
		const parser = new LogLineParser();
		const withDate = parser.parse('- [ ] d [logType:: expense] [date:: 2024-05-01] [cost:: 1]');
		expect(validator.validate(withDate, expenseType(), '2024-01-01').date).toBe('2024-05-01');
		const without = parser.parse('- [ ] d [logType:: expense] [cost:: 1]');
		expect(validator.validate(without, expenseType(), '2024-01-01').date).toBe('2024-01-01');
		expect(validator.validate(without, expenseType()).date).toBeUndefined();
	});
});
