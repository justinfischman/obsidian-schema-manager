import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import { SchemaDiff } from '../../../src/domain/SchemaDiff';
import type { DiffOperation } from '../../../src/domain/SchemaDiff';
import { NumberPropertyType } from '../../../src/domain/properties/NumberPropertyType';
import { PropertyTypeRegistry } from '../../../src/domain/properties/PropertyTypeRegistry';
import { MigrationPlanner } from '../../../src/services/migration/MigrationPlanner';
import { InMemoryVault } from '../../fakes/InMemoryVault';

function registry(): PropertyTypeRegistry {
	const r = new PropertyTypeRegistry();
	r.register(new NumberPropertyType());
	return r;
}

const RENAME: DiffOperation = { kind: 'rename', propertyId: 'p1', fromKey: 'old', toKey: 'new' };

function setup(): { vault: InMemoryVault; planner: MigrationPlanner } {
	const vault = new InMemoryVault();
	vault.seedNote('People/a.md', { old: 'x' });
	vault.seedNote('People/b.md', { old: 'y', new: 'z' });
	vault.seedNote('People/c.md', { other: 1 });
	vault.seedNote('People/d.md', { new: 'only' });
	vault.seedNote('People/e.md', { old: null });
	const entities = {
		list: async (typeId: string): Promise<EntityRef[]> =>
			(await vault.listNotes('People')).map((p) => new EntityRef(typeId, p, p)),
	};
	return { vault, planner: new MigrationPlanner(entities, vault.frontmatter, registry()) };
}

describe('MigrationPlanner rename', () => {
	it('plans notes with the old key and no new key, and reports conflicts', async () => {
		const { planner } = setup();
		const plan = await planner.plan('person', new SchemaDiff([RENAME]));
		expect(plan.typeId).toBe('person');
		expect(plan.notes.map((n) => n.path)).toEqual(['People/a.md', 'People/e.md']);
		expect(plan.notes[0]?.changes).toEqual([{ kind: 'rename', fromKey: 'old', toKey: 'new' }]);
		expect(plan.operations).toEqual([
			{ operation: RENAME, affected: 2, conflicts: 1, samples: ['People/a.md', 'People/e.md'] },
		]);
	});

	it('previews reorder and defaultChange with no note changes', async () => {
		const { planner } = setup();
		const diff = new SchemaDiff([
			{ kind: 'reorder', propertyId: 'p1', fromIndex: 0, toIndex: 1 },
			{ kind: 'defaultChange', propertyId: 'p1', key: 'old', from: 'a', to: 'b' },
		]);
		const plan = await planner.plan('person', diff);
		expect(plan.notes).toEqual([]);
		expect(plan.operations.map((o) => o.affected)).toEqual([0, 0]);
	});
});
