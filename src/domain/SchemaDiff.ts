import type { FrontmatterValue, PropertyDefinition } from './PropertyDefinition';

export type DiffOperation =
	| { readonly kind: 'add'; readonly property: PropertyDefinition }
	| { readonly kind: 'remove'; readonly property: PropertyDefinition }
	| { readonly kind: 'rename'; readonly propertyId: string; readonly fromKey: string; readonly toKey: string }
	| { readonly kind: 'retype'; readonly propertyId: string; readonly key: string; readonly fromTypeId: string; readonly toTypeId: string }
	| { readonly kind: 'reorder'; readonly propertyId: string; readonly fromIndex: number; readonly toIndex: number }
	| { readonly kind: 'defaultChange'; readonly propertyId: string; readonly key: string; readonly from?: FrontmatterValue; readonly to?: FrontmatterValue };

export type DiffOperationKind = DiffOperation['kind'];

const DESTRUCTIVE: ReadonlySet<DiffOperationKind> = new Set(['remove', 'retype']);

/** Immutable list of changes between two schema versions. */
export class SchemaDiff {
	readonly operations: readonly DiffOperation[];

	constructor(operations: readonly DiffOperation[]) {
		this.operations = Object.freeze([...operations]);
	}

	isEmpty(): boolean {
		return this.operations.length === 0;
	}

	/** Remove and retype can lose data; the preview must warn about them. */
	isDestructive(): boolean {
		return this.operations.some((op) => DESTRUCTIVE.has(op.kind));
	}

	/** Operation count per kind, omitting kinds with no operations. */
	summarize(): Readonly<Partial<Record<DiffOperationKind, number>>> {
		const counts: Partial<Record<DiffOperationKind, number>> = {};
		for (const op of this.operations) counts[op.kind] = (counts[op.kind] ?? 0) + 1;
		return counts;
	}
}
