import type { DiffOperation } from '../../domain/SchemaDiff';

/** One-line sentence-case description of a schema operation for the preview. */
export function describeOperation(operation: DiffOperation): string {
	switch (operation.kind) {
		case 'add':
			return `Add property "${operation.property.key}"`;
		case 'remove':
			return `Remove property "${operation.property.key}"`;
		case 'rename':
			return `Rename "${operation.fromKey}" to "${operation.toKey}"`;
		case 'retype':
			return `Change type of "${operation.key}" from ${operation.fromTypeId} to ${operation.toTypeId}`;
		case 'reorder':
			return `Move a property from position ${operation.fromIndex + 1} to ${operation.toIndex + 1}`;
		case 'defaultChange':
			return `Change default of "${operation.key}"`;
	}
}

/** Operations that can lose data and need an explicit confirmation. */
export function isDestructiveOperation(operation: DiffOperation): boolean {
	return operation.kind === 'remove' || operation.kind === 'retype';
}
