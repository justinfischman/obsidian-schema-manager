import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import { PickerState, type PickerStateOptions } from '../../../src/ui/state/PickerState';

const ref = (type: string, name: string): EntityRef => new EntityRef(type, `${type}/${name}.md`, name);
const DATA: Record<string, EntityRef[]> = {
	person: [ref('person', 'Ada'), ref('person', 'Bob'), ref('person', 'Cy')],
	place: [ref('place', 'Paris')],
};

function make(overrides: Partial<PickerStateOptions> = {}): PickerState {
	return new PickerState({
		types: [{ id: 'person', name: 'Person' }, { id: 'place', name: 'Place' }],
		multiple: true,
		allowCreate: true,
		find: (typeId, query) =>
			Promise.resolve((DATA[typeId] ?? []).filter((r) => r.name.toLowerCase().includes(query.toLowerCase()))),
		...overrides,
	});
}

describe('PickerState', () => {
	it('starts on the type step and moves to entities', async () => {
		const s = make();
		expect(s.step).toBe('type');
		expect(s.rows()).toEqual([]);
		await s.chooseType('person');
		expect(s.step).toBe('entity');
		expect(s.rows()).toHaveLength(3);
	});

	it('skips the type step for a single type and cannot go back', () => {
		const s = make({ types: [{ id: 'person', name: 'Person' }] });
		expect(s.step).toBe('entity');
		expect(s.canGoBack).toBe(false);
		expect(s.back()).toBe(false);
	});

	it('prefills and applies the initial query on the first listing', async () => {
		const single = make({ types: [{ id: 'person', name: 'Person' }], initialQuery: 'b' });
		expect(single.query).toBe('b');
		await single.refresh();
		expect(single.rows().map((r) => (r.kind === 'entity' ? r.ref.name : r.label))).toContain('Bob');
		expect(single.rows().filter((r) => r.kind === 'entity')).toHaveLength(1);
		const multi = make({ initialQuery: 'a' });
		await multi.chooseType('person');
		expect(multi.query).toBe('a');
		expect(multi.rows().filter((r) => r.kind === 'entity')).toHaveLength(1);
	});

	it('toggles multiple selections in selection order', async () => {
		const s = make();
		await s.chooseType('person');
		s.toggle(DATA.person![1]!);
		s.toggle(DATA.person![0]!);
		expect(s.result()).toEqual({ kind: 'selection', refs: [DATA.person![1], DATA.person![0]] });
		s.toggle(DATA.person![1]!);
		expect(s.result()).toEqual({ kind: 'selection', refs: [DATA.person![0]] });
	});

	it('replaces the choice in single-select mode', async () => {
		const s = make({ multiple: false });
		await s.chooseType('person');
		s.toggle(DATA.person![0]!);
		s.toggle(DATA.person![1]!);
		expect(s.result()).toEqual({ kind: 'selection', refs: [DATA.person![1]] });
	});

	it('keeps the selection while the query changes', async () => {
		const s = make();
		await s.chooseType('person');
		s.toggle(DATA.person![0]!);
		await s.setQuery('bo');
		expect(s.rows().filter((r) => r.kind === 'entity')).toHaveLength(1);
		expect(s.canConfirm()).toBe(true);
	});

	it('shows a create row only without an exact match', async () => {
		const s = make();
		await s.chooseType('person');
		await s.setQuery('Zed');
		const row = s.rows().at(-1);
		expect(row).toMatchObject({ kind: 'create', name: 'Zed', label: 'Create Zed as Person' });
		await s.setQuery('ada');
		expect(s.rows().some((r) => r.kind === 'create')).toBe(false);
		await s.setQuery('');
		expect(s.rows().some((r) => r.kind === 'create')).toBe(false);
	});

	it('hides the create row when creation is not allowed', async () => {
		const s = make({ allowCreate: false });
		await s.chooseType('person');
		await s.setQuery('Zed');
		expect(s.rows()).toEqual([]);
		expect(s.chooseCreate()).toBe(false);
	});

	it('returns a create request and clears it when an entity is toggled', async () => {
		const s = make();
		await s.chooseType('person');
		await s.setQuery(' Zed ');
		expect(s.chooseCreate()).toBe(true);
		expect(s.result()).toEqual({ kind: 'create', typeId: 'person', name: 'Zed' });
		s.toggle(DATA.person![0]!);
		expect(s.result()).toEqual({ kind: 'selection', refs: [DATA.person![0]] });
	});

	it('orders recents first, most recent first, then search order', async () => {
		const s = make({ recents: () => ['person/Cy.md', 'person/Bob.md'] });
		await s.chooseType('person');
		const names = s.rows().flatMap((r) => (r.kind === 'entity' ? [r.ref.name] : []));
		expect(names).toEqual(['Cy', 'Bob', 'Ada']);
	});

	it('goes back to the type step and drops state', async () => {
		const s = make();
		await s.chooseType('person');
		s.toggle(DATA.person![0]!);
		expect(s.back()).toBe(true);
		expect(s.step).toBe('type');
		expect(s.result()).toBeUndefined();
		await s.chooseType('place');
		expect(s.rows()).toHaveLength(1);
	});

	it('ignores a stale search that resolves late', async () => {
		let release: (() => void) | undefined;
		const s = make({
			find: (_t, query) =>
				query === 'slow'
					? new Promise((resolve) => {
							release = () => resolve([ref('person', 'Slow')]);
						})
					: Promise.resolve([ref('person', 'Fast')]),
		});
		await s.chooseType('person');
		const slow = s.setQuery('slow');
		await s.setQuery('fast');
		release?.();
		await slow;
		expect(s.rows().flatMap((r) => (r.kind === 'entity' ? [r.ref.name] : []))).toEqual(['Fast']);
	});

	it('rejects an unknown type', async () => {
		await expect(make().chooseType('nope')).rejects.toThrow(/Unknown/);
	});
});
