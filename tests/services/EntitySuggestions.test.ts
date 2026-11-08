import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntitySuggestions } from '../../src/services/EntitySuggestions';
import type { InlineParse } from '../../src/services/InlineEntityParser';

const types = [
	{ id: 'film', name: 'Film' },
	{ id: 'book', name: 'Book' },
	{ id: 'bookclub', name: 'Book club' },
];
const books = ['Dune', 'Dune Messiah', 'Children of Dune', 'Emma'].map((n) => new EntityRef('book', `Books/${n}.md`, n));
const suggestions = new EntitySuggestions();
const typeParse = (typeQuery: string): InlineParse => ({ stage: 'type', start: 0, end: 0, typeQuery });
const nameParse = (name: string): InlineParse => ({ stage: 'name', start: 0, end: 0, typeId: 'book', name });
const labels = (items: ReturnType<EntitySuggestions['suggest']>): string[] => items.map((i) => i.label);

describe('EntitySuggestions type stage', () => {
	it('lists every type by name when nothing is typed', () => {
		expect(labels(suggestions.suggest(typeParse(''), types, []))).toEqual(['Book', 'Book club', 'Film']);
	});

	it('ranks exact, then prefix, then contains, and completes with the id and a colon', () => {
		const items = suggestions.suggest(typeParse('book'), types, []);
		expect(labels(items)).toEqual(['Book', 'Book club']);
		expect(items[0]).toMatchObject({ kind: 'type', typeId: 'book', completion: 'book:' });
		expect(labels(suggestions.suggest(typeParse('lub'), types, []))).toEqual(['Book club']);
		expect(suggestions.suggest(typeParse('zzz'), types, [])).toEqual([]);
	});

	it('matches ids too, ignoring case', () => {
		expect(labels(suggestions.suggest(typeParse('FIL'), types, []))).toEqual(['Film']);
	});
});

describe('EntitySuggestions name stage', () => {
	it('lists the existing entities, then offers Create for a new name', () => {
		const items = suggestions.suggest(nameParse('dun'), types, books);
		expect(labels(items)).toEqual(['Dune', 'Dune Messiah', 'Children of Dune', 'Create "dun"']);
		expect(items.at(-1)).toEqual({ kind: 'create', typeId: 'book', name: 'dun', label: 'Create "dun"' });
	});

	it('omits Create when an entity has exactly that name, ignoring case and outer spaces', () => {
		expect(labels(suggestions.suggest(nameParse(' DUNE '), types, books))).toEqual(['Dune', 'Dune Messiah', 'Children of Dune']);
	});

	it('offers only Create when nothing matches, trimming the name and keeping inner spaces', () => {
		const items = suggestions.suggest(nameParse('  Brand new  '), types, books);
		expect(items).toEqual([{ kind: 'create', typeId: 'book', name: 'Brand new', label: 'Create "Brand new"' }]);
	});

	it('shows all entities and no Create for an empty or blank name', () => {
		expect(labels(suggestions.suggest(nameParse(''), types, books))).toEqual(['Children of Dune', 'Dune', 'Dune Messiah', 'Emma']);
		expect(suggestions.suggest(nameParse('   '), types, []).length).toBe(0);
	});

	it('caps the entity list but still ends with Create', () => {
		const many = Array.from({ length: 10 }, (_, i) => new EntityRef('book', `Books/Vol ${i}.md`, `Vol ${i}`));
		const items = new EntitySuggestions(3).suggest(nameParse('vol'), types, many);
		expect(items.map((i) => i.kind)).toEqual(['open', 'open', 'open', 'create']);
	});

	it('highlights Create by default when present, else the first item', () => {
		expect(suggestions.defaultIndex(suggestions.suggest(nameParse('dun'), types, books))).toBe(3);
		expect(suggestions.defaultIndex(suggestions.suggest(nameParse('dune'), types, books))).toBe(0);
		expect(suggestions.defaultIndex([])).toBe(0);
	});
});
