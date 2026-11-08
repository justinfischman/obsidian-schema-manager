import { describe, expect, it } from 'vitest';
import { LogLineFormatter, type LogLineInput } from '../../../src/domain/logs/LogLineFormatter';
import { LogLineParser } from '../../../src/domain/logs/LogLineParser';
import { LogType } from '../../../src/domain/logs/LogType';
import { Schema } from '../../../src/domain/Schema';
import { AARON, BIRTHDAY, EXAMPLE_LINE, expenseType, field, notesType, registry } from './fixtures';

const formatter = new LogLineFormatter(registry);
const parser = new LogLineParser();

function line(type: LogType, input: LogLineInput): string {
	const result = formatter.format(type, input);
	if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
	return result.line;
}

function errors(type: LogType, input: LogLineInput): string[] {
	const result = formatter.format(type, input);
	return result.ok ? [] : result.errors.map((e) => `${e.key}: ${e.message}`);
}

const EXAMPLE: LogLineInput = {
	description: "Bought Aaron's gift",
	values: { cost: 42, people: [AARON], event: BIRTHDAY },
};

describe('LogLineFormatter expense', () => {
	it('writes the example line byte for byte and parses it back', () => {
		const text = line(expenseType(), EXAMPLE);
		expect(text).toBe(EXAMPLE_LINE);
		const parsed = parser.parse(text);
		expect(parsed.description).toBe("Bought Aaron's gift");
		expect(parsed.logTypeId).toBe('expense');
		expect(parsed.get('cost')?.text).toBe('42');
		expect(parsed.get('people')?.items).toEqual([AARON]);
		expect(parsed.get('event')?.text).toBe(BIRTHDAY);
	});

	it('renders the paid checkbox as a field', () => {
		const text = line(expenseType(), { ...EXAMPLE, values: { ...EXAMPLE.values, paid: true } });
		expect(text).toBe(`${EXAMPLE_LINE} [paid:: true]`);
		expect(line(expenseType(), { ...EXAMPLE, values: { cost: 1, paid: false } })).toContain('[paid:: false]');
	});

	it('uses a task prefix for task types and a bullet otherwise', () => {
		expect(line(expenseType(), EXAMPLE).startsWith('- [ ] ')).toBe(true);
		expect(line(expenseType({ isTask: false }), EXAMPLE).startsWith('- Bought')).toBe(true);
		expect(line(expenseType(), { ...EXAMPLE, checked: true }).startsWith('- [x] ')).toBe(true);
	});

	it('parses the checkbox state both ways and the other prefixes', () => {
		expect(parser.parse('- [ ] a [logType:: x]')).toMatchObject({ prefix: 'task', checked: false });
		expect(parser.parse('- [x] a [logType:: x]')).toMatchObject({ prefix: 'task', checked: true });
		expect(parser.parse('- [X] a [logType:: x]')).toMatchObject({ prefix: 'task', checked: true });
		expect(parser.parse('- a [logType:: x]')).toMatchObject({ prefix: 'bullet', checked: false });
		expect(parser.parse('a [logType:: x]')).toMatchObject({ prefix: 'none', description: 'a' });
	});

	it('appends the tag only when addTag is on and never reads it as data', () => {
		expect(line(expenseType(), EXAMPLE)).not.toContain('#');
		const tagged = line(expenseType({ addTag: true }), EXAMPLE);
		expect(tagged.endsWith(' #expense')).toBe(true);
		const parsed = parser.parse(tagged);
		expect(parsed.tags).toEqual(['#expense']);
		expect(parsed.fields.map((f) => f.key)).toEqual(['logType', 'cost', 'people', 'event']);
		expect(parsed.get('event')?.text).toBe(BIRTHDAY);
	});

	it('keeps a hashtag inside a value as data, not as a tag', () => {
		const parsed = parser.parse('- a [logType:: note] [text:: #hello]');
		expect(parsed.tags).toEqual([]);
		expect(parsed.get('text')?.text).toBe('#hello');
	});
});

describe('LogLineFormatter lists', () => {
	it('writes several, one and no items', () => {
		const two = line(expenseType(), { description: 'd', values: { cost: 1, people: [AARON, '[[People/B|B]]'] } });
		expect(two).toContain(`[people:: ${AARON}, [[People/B|B]]]`);
		expect(parser.parse(two).get('people')?.items).toEqual([AARON, '[[People/B|B]]']);
		const one = line(expenseType(), { description: 'd', values: { cost: 1, people: [AARON] } });
		expect(parser.parse(one).get('people')?.items).toEqual([AARON]);
		for (const empty of [[], null, undefined]) {
			expect(line(expenseType(), { description: 'd', values: { cost: 1, people: empty } })).not.toContain('people');
		}
	});

	it('accepts a single string for a list field and a bare name for a link', () => {
		expect(line(expenseType(), { description: 'd', values: { cost: 1, people: 'Aaron' } })).toContain('[people:: [[Aaron]]]');
	});

	it('keeps commas inside link labels and inside plain items', () => {
		const label = '[[People/A|Smith, Jo]]';
		const text = line(expenseType(), { description: 'd', values: { cost: 1, people: [label, AARON] } });
		expect(parser.parse(text).get('people')?.items).toEqual([label, AARON]);
		const labels = line(expenseType(), { description: 'd', values: { cost: 1, labels: ['a', 'c,d'] } });
		expect(labels).toContain('[labels:: a, c\\,d]');
		expect(parser.parse(labels).get('labels')?.items).toEqual(['a', 'c,d']);
	});
});

describe('LogLineFormatter escaping', () => {
	const note = notesType();

	function roundTrip(text: string): string | undefined {
		const written = line(note, { description: 'd', values: { text } });
		return parser.parse(written).get('text')?.text;
	}

	it.each([
		['pipe', 'a|b'],
		['closing bracket', 'a]b'],
		['opening bracket', 'a[b'],
		['balanced brackets', 'see [[x]] and [y]'],
		['double colon', 'a::b'],
		['triple colon', 'a:::b'],
		['field lookalike', '[x:: y]'],
		['comma', 'a, b'],
		['quotes', 'say "hi" and \'bye\''],
		['apostrophe', "Aaron's"],
		['backslash', 'C:\\dir\\'],
		['unicode', 'caf\u00e9 \u65e5\u672c\u8a9e \ud83d\ude00'],
	])('round trips %s in a value', (_name, text) => {
		expect(roundTrip(text)).toBe(text);
	});

	it('round trips hostile text in the description', () => {
		for (const description of ['a [b] c', 'tag #x ok', 'a::b', 'end\\', 'C:\\dir\\sub \\[x\\]', '[[A|B]] and ]', 'a [key: v]', "Aaron's \u00e9"]) {
			const text = line(note, { description, values: {} });
			const parsed = parser.parse(text);
			expect(parsed.description).toBe(description);
			expect(parsed.logTypeId).toBe('note');
			expect(parsed.fields).toHaveLength(1);
		}
	});

	it('writes the description verbatim, without escapes', () => {
		expect(line(note, { description: 'C:\\dir [a]::b', values: {} })).toBe('- C:\\dir [a]::b [logType:: note]');
	});

	it.each([
		['a field lookalike', 'x [logType:: other] y'],
		['a field lookalike with a key', 'paid [k:: v] ok'],
		['an escaped field lookalike', 'x \\[k:: v]'],
		['a checkbox at the start of a bullet line', '[ ] not a task'],
	])('rejects a description with %s on a non-task line', (_name, description) => {
		expect(errors(note, { description, values: {} })).toEqual([expect.stringContaining('description:')]);
	});

	it('accepts a leading checkbox text on a task line', () => {
		const task = expenseType();
		const text = line(task, { description: '[ ] x', values: { cost: 1 } });
		expect(parser.parse(text).description).toBe('[ ] x');
	});

	it('handles a very long description', () => {
		const description = 'word '.repeat(5000).trim();
		expect(parser.parse(line(note, { description, values: {} })).description).toBe(description);
	});

	it('collapses newline runs to one space in descriptions and values', () => {
		const text = line(note, { description: 'a\r\nb\n\nc\rd', values: { text: 'x\ny', items: ['p\r\nq'] } });
		expect(text).toBe('- a b c d [logType:: note] [text:: x y] [items:: p q]');
	});

	it('writes list items with escapes and omits blank items', () => {
		const text = line(note, { description: 'd', values: { items: ['a,b', ' ', 'c]'] } });
		expect(text).toContain('[items:: a\\,b, c\\]]');
		expect(parser.parse(text).get('items')?.items).toEqual(['a,b', 'c]']);
	});

	it('rejects a link that cannot be written', () => {
		const bad = '[[People/a\\b|A]]';
		expect(errors(expenseType(), { description: 'd', values: { cost: 1, event: bad } })).toEqual([
			expect.stringContaining('event: Link'),
		]);
	});
});

describe('LogLineFormatter errors', () => {
	it('reports a missing required field, an empty description and unknown fields', () => {
		expect(errors(expenseType(), { description: 'd', values: {} })).toEqual(['cost: cost is required']);
		expect(errors(expenseType(), { description: ' \n ', values: { cost: 1 } })).toEqual(['description: Description is required']);
		expect(errors(expenseType(), { description: 'd', values: { cost: 1, nope: 'x' } })).toEqual(['nope: Unknown field "nope"']);
	});

	it('reports wrong types and bad list items', () => {
		expect(errors(expenseType(), { description: 'd', values: { cost: 'abc' } })).toEqual(['cost: Not a number']);
		expect(errors(expenseType(), { description: 'd', values: { cost: 1, people: ['[[a]', 'x|y'] } })).toHaveLength(1);
		expect(errors(expenseType(), { description: 'd', values: { cost: [1, 2] } })).toEqual(['cost: cost takes a single value']);
		expect(errors(expenseType(), { description: 'd', values: { cost: 1, category: 'other' } })).toHaveLength(1);
	});

	it('reports an unknown property type instead of throwing', () => {
		const broken = new LogType({
			id: 'odd',
			name: 'Odd',
			isTask: false,
			addTag: false,
			schema: new Schema(1, [field('q', 'mystery')]),
		});
		expect(errors(broken, { description: 'd', values: { q: 'x' } })).toEqual(['q: Unknown property type "mystery"']);
	});

	it('writes multi-select values through the type', () => {
		const text = line(expenseType(), { description: 'd', values: { cost: 1, labels: ['A', 'b'] } });
		expect(text).toContain('[labels:: a, b]');
	});
});
