import type { DiffOperation } from '../../domain/SchemaDiff';
import type { FrontmatterValue, PropertyDefinition } from '../../domain/PropertyDefinition';

/** What a migration does to one note's frontmatter. Reorder and default changes touch no note. */
export type NoteChange =
	| { readonly kind: 'rename'; readonly fromKey: string; readonly toKey: string }
	| { readonly kind: 'add'; readonly key: string; readonly value: FrontmatterValue }
	| { readonly kind: 'remove'; readonly key: string }
	| { readonly kind: 'convert'; readonly key: string; readonly toTypeId: string; readonly value: FrontmatterValue };

export interface PlannedNote {
	readonly path: string;
	readonly changes: readonly NoteChange[];
}

/** Dry-run result for one schema operation. */
export interface OperationPreview {
	readonly operation: DiffOperation;
	/** Notes this operation will change. */
	readonly affected: number;
	/** Notes it cannot change safely, for example a rename whose target key already exists. */
	readonly conflicts: number;
	/** Up to `SAMPLE_LIMIT` affected paths. */
	readonly samples: readonly string[];
}

export const SAMPLE_LIMIT = 5;

/** What to do with notes that still carry a property removed from the schema. */
export type RemovedPropertyPolicy = 'keep' | 'delete';

/** Extra input the planner needs beyond the diff. */
export interface PlanOptions {
	/** Required when the diff removes a property. The UI resolves 'ask' before planning. */
	readonly removedPolicy?: RemovedPropertyPolicy;
	/** Definitions from the new schema; required when the diff retypes a property. */
	readonly properties?: readonly PropertyDefinition[];
}

export interface MigrationPlan {
	readonly typeId: string;
	readonly operations: readonly OperationPreview[];
	/** Only notes with at least one change, sorted by path. */
	readonly notes: readonly PlannedNote[];
}

/** A key's state before the migration touched it. */
export interface KeyState {
	readonly key: string;
	readonly present: boolean;
	readonly value?: FrontmatterValue;
}

export interface UndoEntry {
	readonly path: string;
	readonly before: readonly KeyState[];
	/** The note's full key order before the migration, used to restore it on undo. */
	readonly order?: readonly string[];
}

export const UNDO_FORMAT_VERSION = 1;
export const MIGRATION_FOLDER = '.schema-manager/migrations';

/** Persisted at `MIGRATION_FOLDER/<id>.json`. Rewritten after every batch so a crash loses nothing. */
export interface UndoRecord {
	readonly formatVersion: number;
	readonly id: string;
	readonly typeId: string;
	readonly createdAt: string;
	/** Notes already migrated, in order. */
	readonly entries: readonly UndoEntry[];
	/**
	 * Paths whose before-state is recorded but whose edit is not confirmed yet. Saved before a batch
	 * is edited, so a crash cannot leave an edited note without undo data. Empty between batches.
	 */
	readonly pendingPaths?: readonly string[];
	/** True once the run reached the end of the plan. */
	readonly complete: boolean;
	/** Set after an undo ran. An undone record cannot be undone or resumed again. */
	readonly undoneAt?: string;
	/** The saved schema file before this migration (see `SchemaStore.snapshot`). Undo restores it so schema and notes match. */
	readonly schemaBefore?: string;
}

export interface MigrationFailure {
	readonly path: string;
	readonly message: string;
}

export interface MigrationProgress {
	readonly done: number;
	readonly total: number;
}

export interface MigrationResult {
	readonly recordId: string;
	readonly applied: number;
	/** Notes skipped because a resumed record already holds them. */
	readonly skipped: number;
	readonly failed: readonly MigrationFailure[];
}

export interface MigrationRunOptions {
	readonly batchSize: number;
	readonly onProgress?: (progress: MigrationProgress) => void;
	/** Continue a partial record instead of starting a new one. */
	readonly resume?: UndoRecord;
	/** Copy each touched note's raw content to the backup folder before editing it. */
	readonly backup?: boolean;
	/** Stored in the undo record so an undo can restore the schema as well as the notes. */
	readonly schemaBefore?: string;
}

export class MigrationInProgressError extends Error {
	constructor() {
		super('Another migration is already running');
		this.name = 'MigrationInProgressError';
	}
}
