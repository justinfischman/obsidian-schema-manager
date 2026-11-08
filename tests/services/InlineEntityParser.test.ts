import { describe, expect, it } from 'vitest';
import { InlineEntityParser } from '../../src/services/InlineEntityParser';

const parser = new InlineEntityParser(() => [
	{ id: 'book', name: 'Book' },
	{ id: 'bookclub', name: 'Book club' },
	{ id: 'film', name: 'Film' },
	{ id: 'person', name: 'Person' },
	{ id: 'place', name: 'Place' },
]);

describe('InlineEntityParser.parse', () => {
	it('is in the type stage with no colon, with an empty query right after the trigger', () => {
		expect(parser.parse('@@', '@@')).toEqual({ stage: 'type', start: 0, end: 2, typeQuery: '' });
		expect(parser.parse('@@fi', '@@')).toEqual({ stage: 'type', start: 0, end: 4, typeQuery: 'fi' });
	});

	it('resolves the type by id or name, ignoring case, and keeps the name', () => {
		expect(parser.parse('@@film:Alien', '@@')).toEqual({ stage: 'name', start: 0, end: 12, typeId: 'film', name: 'Alien' });
		expect(parser.parse('@@FILM:Alien', '@@')).toMatchObject({ typeId: 'film' });
		expect(parser.parse('@@Book club:Dune', '@@')).toMatchObject({ typeId: 'bookclub', name: 'Dune' });
	});

	it('allows an empty name and trims spaces after the colon', () => {
		expect(parser.parse('@@film:', '@@')).toMatchObject({ stage: 'name', name: '' });
		expect(parser.parse('@@film:   ', '@@')).toMatchObject({ stage: 'name', name: '' });
		expect(parser.parse('@@film: Alien', '@@')).toMatchObject({ name: 'Alien' });
	});

	it('keeps spaces and colons inside the name', () => {
		expect(parser.parse('@@film:The Thing: 1982 ', '@@')).toMatchObject({ name: 'The Thing: 1982 ' });
	});

	it('prefers an exact match over a longer type that shares the prefix', () => {
		expect(parser.parse('@@book:Dune', '@@')).toMatchObject({ typeId: 'book' });
	});

	it('resolves a unique prefix and gives nothing for an ambiguous or unknown one', () => {
		expect(parser.parse('@@fi:Alien', '@@')).toMatchObject({ typeId: 'film' });
		expect(parser.parse('@@pe:Ann', '@@')).toMatchObject({ typeId: 'person' });
		expect(parser.parse('@@p:Ann', '@@')).toBeUndefined();
		expect(parser.parse('@@zzz:Ann', '@@')).toBeUndefined();
		expect(parser.parse('@@:Ann', '@@')).toBeUndefined();
	});

	it('finds the trigger in the middle of a line and reports its offset', () => {
		expect(parser.parse('I loved @@film:Alien', '@@')).toEqual({ stage: 'name', start: 8, end: 20, typeId: 'film', name: 'Alien' });
		expect(parser.parse('see (@@fi', '@@')).toMatchObject({ stage: 'type', start: 5 });
	});

	it('uses the last trigger on the line', () => {
		expect(parser.parse('@@film:Alien and @@person:Ripley', '@@')).toMatchObject({ typeId: 'person', name: 'Ripley', start: 17 });
	});

	it('ignores a trigger glued to a word and falls back to an earlier one', () => {
		expect(parser.parse('mail@@film:x', '@@')).toBeUndefined();
		expect(parser.parse('@@film:Alien mail@@x', '@@')).toMatchObject({ stage: 'name', typeId: 'film', start: 0, name: 'Alien mail@@x' });
	});

	it('gives nothing when text, spaces or closed links follow the wrong way', () => {
		expect(parser.parse('no trigger here', '@@')).toBeUndefined();
		expect(parser.parse('@@ film:x', '@@')).toBeUndefined();
		expect(parser.parse('@@film:x]] more', '@@')).toBeUndefined();
		expect(parser.parse('@@film:x\ny', '@@')).toBeUndefined();
	});

	it('works with other valid triggers and rejects invalid ones', () => {
		expect(parser.parse('!!film:Alien', '!!')).toMatchObject({ typeId: 'film' });
		expect(parser.parse('@@film:Alien', '!!')).toBeUndefined();
		expect(parser.parse('@film:Alien', '@')).toBeUndefined();
		expect(parser.parse('[[film:Alien', '[[')).toBeUndefined();
		expect(parser.parse('film:Alien', '')).toBeUndefined();
	});

	it('does not loop on a trigger at the start of an otherwise glued run', () => {
		expect(parser.parse('@@@@', '@@')).toBeDefined();
	});
});

describe('InlineEntityParser.parseBare', () => {
	it('reads type:name without a trigger', () => {
		expect(parser.parseBare('book:Dune')).toEqual({ stage: 'name', start: 0, end: 9, typeId: 'book', name: 'Dune' });
		expect(parser.parseBare('fi')).toMatchObject({ stage: 'type', typeQuery: 'fi' });
		expect(parser.parseBare('')).toMatchObject({ stage: 'type', typeQuery: '' });
	});

	it('gives nothing for an unknown type or leading space', () => {
		expect(parser.parseBare('nope:Dune')).toBeUndefined();
		expect(parser.parseBare(' book:Dune')).toBeUndefined();
	});
});
