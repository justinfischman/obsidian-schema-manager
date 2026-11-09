import { describe, expect, it } from 'vitest';
import { ReferenceListState } from '../../../src/ui/state/ReferenceListState';

const options = ['Ada', 'Grace', 'Alan', 'Barbara'].map((name) => ({ value: `[[${name}]]`, label: name }));

describe('ReferenceListState', () => {
	it('starts with the chosen values, dropping blanks and duplicates', () => {
		const state = new ReferenceListState(['[[Ada]]', '', '[[Ada]]']);
		expect(state.values()).toEqual(['[[Ada]]']);
	});

	it('shows a chosen value as its own text until options load, then as the name', () => {
		const state = new ReferenceListState(['[[Ada]]']);
		expect(state.chosen()).toEqual([{ value: '[[Ada]]', label: '[[Ada]]' }]);
		state.setOptions(options);
		expect(state.chosen()).toEqual([{ value: '[[Ada]]', label: 'Ada' }]);
	});

	it('filters by typed text, prefix matches first, and hides chosen values', () => {
		const state = new ReferenceListState(['[[Alan]]']);
		state.setOptions(options);
		expect(state.suggestions('a').map((o) => o.label)).toEqual(['Ada', 'Grace', 'Barbara']);
		expect(state.suggestions('  GR ').map((o) => o.label)).toEqual(['Grace']);
		expect(state.suggestions('zzz')).toEqual([]);
	});

	it('limits the number of suggestions', () => {
		const many = Array.from({ length: 30 }, (_, i) => ({ value: `[[N${i}]]`, label: `N${i}` }));
		const state = new ReferenceListState([], 8);
		state.setOptions(many);
		expect(state.suggestions('')).toHaveLength(8);
	});

	it('adds, removes and removes the last chip', () => {
		const state = new ReferenceListState();
		expect(state.add('[[Ada]]')).toBe(true);
		expect(state.add('[[Ada]]')).toBe(false);
		expect(state.add('')).toBe(false);
		state.add('[[Grace]]');
		expect(state.remove('[[Ada]]')).toBe(true);
		expect(state.remove('[[Ada]]')).toBe(false);
		expect(state.removeLast()).toBe(true);
		expect(state.removeLast()).toBe(false);
		expect(state.values()).toEqual([]);
	});
});
