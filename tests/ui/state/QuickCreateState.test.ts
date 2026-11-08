import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import { EntitySuggestions } from '../../../src/services/EntitySuggestions';
import { InlineEntityParser } from '../../../src/services/InlineEntityParser';
import { QuickCreateState } from '../../../src/ui/state/QuickCreateState';

const types = [
	{ id: 'book', name: 'Book' },
	{ id: 'film', name: 'Film' },
];
const dune = new EntityRef('book', 'Books/Dune.md', 'Dune');

function makeState(list: (typeId: string) => Promise<readonly EntityRef[]> = async () => [dune]): QuickCreateState {
	return new QuickCreateState({
		parser: new InlineEntityParser(() => types),
		suggestions: new EntitySuggestions(),
		types: () => types,
		list,
	});
}

describe('QuickCreateState', () => {
	it('offers types first and completing one continues with the type and a colon', async () => {
		const state = makeState();
		await state.setInput('bo');
		expect(state.items.map((i) => i.kind)).toEqual(['type']);
		expect(state.accept()).toEqual({ kind: 'continue', input: 'book:' });
	});

	it('creates a new name: Create is highlighted and Enter yields it', async () => {
		const state = makeState();
		await state.setInput('book:Dun');
		expect(state.items.map((i) => i.kind)).toEqual(['open', 'create']);
		expect(state.selected).toBe(1);
		expect(state.accept()).toEqual({ kind: 'done', result: { kind: 'create', typeId: 'book', name: 'Dun' } });
	});

	it('opens an existing entity when it is highlighted', async () => {
		const state = makeState();
		await state.setInput('book:Dune');
		expect(state.accept()).toEqual({ kind: 'done', result: { kind: 'open', ref: dune } });
	});

	it('acts on nothing for an empty name list, unknown type or blank name', async () => {
		const state = makeState(async () => []);
		await state.setInput('book:');
		expect(state.accept()).toBeUndefined();
		await state.setInput('nope:x');
		expect(state.items).toEqual([]);
		expect(state.accept()).toBeUndefined();
		await state.setInput('book:   ');
		expect(state.accept()).toBeUndefined();
	});

	it('wraps the highlight at both ends', async () => {
		const state = makeState();
		await state.setInput('book:Dun');
		state.move(1);
		expect(state.selected).toBe(0);
		state.move(-1);
		expect(state.selected).toBe(1);
	});

	it('still offers Create when the type folder cannot be listed', async () => {
		const state = makeState(async () => {
			throw new Error('no fixed folder');
		});
		await state.setInput('book:Dune');
		expect(state.accept()).toMatchObject({ result: { kind: 'create', name: 'Dune' } });
	});

	it('ignores a slow earlier lookup that finishes after a newer one', async () => {
		let release: (() => void) | undefined;
		const state = makeState(
			(typeId) =>
				typeId === 'book'
					? new Promise((resolve) => {
							release = () => resolve([dune]);
						})
					: Promise.resolve([]),
		);
		const slow = state.setInput('book:Dune');
		await state.setInput('film:Alien');
		release?.();
		await slow;
		expect(state.input).toBe('film:Alien');
		expect(state.items.map((i) => i.kind)).toEqual(['create']);
	});

	it('lists each type once and reuses the result', async () => {
		let calls = 0;
		const state = makeState(async () => {
			calls++;
			return [dune];
		});
		await state.setInput('book:D');
		await state.setInput('book:Du');
		expect(calls).toBe(1);
	});
});
