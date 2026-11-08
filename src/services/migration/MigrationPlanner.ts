import type { DiffOperation } from '../../domain/SchemaDiff';
import type { SchemaDiff } from '../../domain/SchemaDiff';
import type { PropertyTypeRegistry } from '../../domain/properties/PropertyTypeRegistry';
import type { PropertyDefinition } from '../../domain/PropertyDefinition';
import type { EntityRef } from '../../domain/EntityRef';
import type { Frontmatter, FrontmatterEditor } from '../../ports/FrontmatterEditor';
import { applyChange, cloneFrontmatter } from './frontmatterOps';
import { SAMPLE_LIMIT } from './types';
import type { MigrationPlan, NoteChange, OperationPreview, PlanOptions, PlannedNote } from './types';

export interface EntityLister {
	list(typeId: string): Promise<EntityRef[]>;
}

/** What one operation does to one note. */
type Outcome = { readonly kind: 'change'; readonly change: NoteChange } | { readonly kind: 'conflict' } | { readonly kind: 'none' };

const NONE: Outcome = { kind: 'none' };

/** Dry-runs a schema diff against the notes of one type without writing anything. */
export class MigrationPlanner {
	constructor(
		private readonly entities: EntityLister,
		private readonly frontmatter: FrontmatterEditor,
		private readonly propertyTypes: PropertyTypeRegistry,
	) {}

	async plan(typeId: string, diff: SchemaDiff, options: PlanOptions = {}): Promise<MigrationPlan> {
		// Fail before reading any note when the options cannot support an operation.
		for (const operation of diff.operations) this.assertPlannable(operation, options);

		const refs = await this.entities.list(typeId);
		const counters = diff.operations.map(() => ({ affected: 0, conflicts: 0, samples: [] as string[] }));
		const notes: PlannedNote[] = [];

		for (const ref of [...refs].sort((a, b) => a.path.localeCompare(b.path))) {
			// Operations run in order against a working copy, so later ones see earlier ones' effects.
			const working = cloneFrontmatter(await this.frontmatter.read(ref.path));
			const changes: NoteChange[] = [];
			diff.operations.forEach((operation, index) => {
				const outcome = this.evaluate(operation, working, options);
				const counter = counters[index];
				if (!counter) return;
				if (outcome.kind === 'conflict') counter.conflicts++;
				if (outcome.kind !== 'change') return;
				changes.push(outcome.change);
					applyChange(working, outcome.change);
				counter.affected++;
				if (counter.samples.length < SAMPLE_LIMIT) counter.samples.push(ref.path);
			});
			if (changes.length > 0) notes.push({ path: ref.path, changes });
		}

		const operations: OperationPreview[] = diff.operations.map((operation, index) => ({
			operation,
			affected: counters[index]?.affected ?? 0,
			conflicts: counters[index]?.conflicts ?? 0,
			samples: counters[index]?.samples ?? [],
		}));
		return { typeId, operations, notes };
	}

	private assertPlannable(operation: DiffOperation, options: PlanOptions): void {
		if (operation.kind === 'remove' && options.removedPolicy !== 'keep' && options.removedPolicy !== 'delete') {
			throw new Error('A removed property needs a policy of "keep" or "delete"');
		}
		if (operation.kind === 'retype') {
			this.retypeTarget(operation, options);
		}
	}

	/** The new definition and both type handlers, resolved once per operation. */
	private retypeTarget(operation: RetypeOperation, options: PlanOptions): PropertyDefinition {
		const definition = options.properties?.find((p) => p.id === operation.propertyId);
		if (definition === undefined) throw new Error(`Retype of ${operation.propertyId} needs its new definition`);
		this.propertyTypes.get(operation.toTypeId);
		return definition;
	}

	/** Add a case here (and in the runner) to support another operation kind. */
	private evaluate(operation: DiffOperation, frontmatter: Frontmatter, options: PlanOptions): Outcome {
		switch (operation.kind) {
			case 'rename':
				return evaluateRename(operation.fromKey, operation.toKey, frontmatter);
			case 'add':
				return evaluateAdd(operation.property, frontmatter);
			case 'remove':
				return options.removedPolicy === 'delete' && Object.hasOwn(frontmatter, operation.property.key)
					? { kind: 'change', change: { kind: 'remove', key: operation.property.key } }
					: NONE;
			case 'retype':
				return this.evaluateRetype(operation, this.retypeTarget(operation, options), frontmatter);
			default:
				return NONE;
		}
	}

	private evaluateRetype(operation: RetypeOperation, definition: PropertyDefinition, frontmatter: Frontmatter): Outcome {
		const { key, toTypeId } = operation;
		if (!Object.hasOwn(frontmatter, key)) return NONE;
		const current = frontmatter[key];
		const result = this.propertyTypes.get(toTypeId).coerce(current, definition);
		if (!result.ok) return { kind: 'conflict' };
		if (JSON.stringify(result.value) === JSON.stringify(current)) return NONE;
		return { kind: 'change', change: { kind: 'convert', key, toTypeId, value: result.value } };
	}
}

type RetypeOperation = Extract<DiffOperation, { kind: 'retype' }>;

function evaluateAdd(property: PropertyDefinition, frontmatter: Frontmatter): Outcome {
	if (Object.hasOwn(frontmatter, property.key)) return NONE;
	// A property without a default is still added, empty, so every note of the type has the key.
	return { kind: 'change', change: { kind: 'add', key: property.key, value: property.defaultValue ?? null } };
}

function evaluateRename(fromKey: string, toKey: string, frontmatter: Frontmatter): Outcome {
	if (!Object.hasOwn(frontmatter, fromKey)) return NONE;
	if (Object.hasOwn(frontmatter, toKey)) return { kind: 'conflict' };
	return { kind: 'change', change: { kind: 'rename', fromKey, toKey } };
}
