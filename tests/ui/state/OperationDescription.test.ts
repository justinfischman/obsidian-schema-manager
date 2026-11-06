import { describe, expect, it } from 'vitest';
import type { DiffOperation } from '../../../src/domain/SchemaDiff';
import { describeOperation, isDestructiveOperation } from '../../../src/ui/state/OperationDescription';

const property = { id: 'p1', key: 'age', label: 'Age', typeId: 'number', required: false, options: {} };

describe('describeOperation', () => {
	it('describes each operation kind', () => {
		const ops: DiffOperation[] = [
			{ kind: 'add', property },
			{ kind: 'remove', property },
			{ kind: 'rename', propertyId: 'p1', fromKey: 'a', toKey: 'b' },
			{ kind: 'retype', propertyId: 'p1', key: 'age', fromTypeId: 'text', toTypeId: 'number' },
			{ kind: 'reorder', propertyId: 'p1', fromIndex: 0, toIndex: 2 },
			{ kind: 'defaultChange', propertyId: 'p1', key: 'age' },
		];
		expect(ops.map(describeOperation)).toEqual([
			'Add property "age"',
			'Remove property "age"',
			'Rename "a" to "b"',
			'Change type of "age" from text to number',
			'Move a property from position 1 to 3',
			'Change default of "age"',
		]);
	});
	it('flags only remove and retype as destructive', () => {
		expect(isDestructiveOperation({ kind: 'remove', property })).toBe(true);
		expect(isDestructiveOperation({ kind: 'add', property })).toBe(false);
	});
});
