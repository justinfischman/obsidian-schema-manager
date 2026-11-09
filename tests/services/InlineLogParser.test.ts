import { describe, expect, it } from 'vitest';
import { InlineLogParser } from '../../src/services/InlineLogParser';

const parser = new InlineLogParser(() => [
	{ id: 'expense', name: 'Expense' },
	{ id: 'exercise', name: 'Workout' },
	{ id: 'note', name: 'Daily note' },
	{ id: 'mood', name: 'Mood' },
]);
const parse = (text: string) => parser.parse(text, '!!', '@@');

describe('InlineLogParser.parse', () => {
	it('finds the trigger with an empty or partial query', () => {
		expect(parse('!!')).toEqual({ start: 0, end: 2, query: '' });
		expect(parse('!!exp')).toEqual({ start: 0, end: 5, query: 'exp' });
		expect(parse('Today: !!exp')).toEqual({ start: 7, end: 12, query: 'exp' });
	});

	it('requires the trigger to start the line or follow a non-letter/digit', () => {
		expect(parse('a!!exp')).toBeUndefined();
		expect(parse('1!!exp')).toBeUndefined();
		expect(parse('- !!exp')).toMatchObject({ start: 2 });
	});

	it('gives nothing after a line break, a closed link or leading space', () => {
		expect(parse('!!exp\nfoo')).toBeUndefined();
		expect(parse('!! exp')).toBeUndefined();
		expect(parse('[[!!x]] y')).toBeUndefined();
		expect(parse('!!exp]]')).toBeUndefined();
	});

	it('gives nothing without the trigger or with an unusable or clashing one', () => {
		expect(parse('exp')).toBeUndefined();
		expect(parser.parse('!!exp', '!', '@@')).toBeUndefined();
		expect(parser.parse('@@exp', '@@', '@@')).toBeUndefined();
		expect(parser.parse('@@@exp', '@@@', '@@')).toBeUndefined();
	});

	it('trims the end of the query', () => {
		expect(parse('!!exp  ')?.query).toBe('exp');
	});
});

describe('InlineLogParser.suggest', () => {
	const ids = (query: string): string[] => parser.suggest(query).map((s) => s.type.id);

	it('offers every type for an empty query', () => {
		expect(ids('')).toEqual(['expense', 'exercise', 'note', 'mood']);
	});

	it('matches id or name, ignoring case, prefix first', () => {
		expect(ids('EX')).toEqual(['expense', 'exercise']);
		expect(ids('work')).toEqual(['exercise']);
		expect(ids('e')).toEqual(['expense', 'exercise', 'note']);
		expect(ids('o')).toEqual(['exercise', 'note', 'mood']);
	});

	it('offers nothing for an unknown query', () => {
		expect(ids('zzz')).toEqual([]);
	});

	it('takes the text after a complete type name as the description', () => {
		expect(parser.suggest('expense Lunch at noon')).toEqual([
			{ type: { id: 'expense', name: 'Expense' }, description: 'Lunch at noon' },
		]);
		expect(parser.suggest('EXPENSE ')[0]?.description).toBe('');
		expect(parser.suggest('workout Run')[0]).toMatchObject({ type: { id: 'exercise' }, description: 'Run' });
	});

	it('matches a multi-word name and prefers the longest name', () => {
		expect(parser.suggest('Daily note Plan')[0]).toMatchObject({ type: { id: 'note' }, description: 'Plan' });
		expect(ids('daily n')).toEqual(['note']);
	});

	it('offers nothing when the text after the first word is not a type', () => {
		expect(ids('exp Lunch')).toEqual([]);
	});
});
